// The monthly engine for packages. Runs once a day (see vercel.json) and does, per running package:
//   1. day after a delivery : count the box, plan the next one, or close the package
//   2. two weeks before     : check-in email with the amount (this is also the payment announcement)
//   3. pause ticked         : skip the box, nothing is charged
//   4. one week before      : charge through the Mollie mandate; retry after 3 days; then a payment link
//   5. still unpaid Tuesday : skip the box
//   6. lost or damaged box  : announce the fee, charge it 7 days later
// Mollie is the memory for charges, so a second run on the same day never charges twice.
const CONFIG = require('./config.js');
const { makeToken } = require('./token.js');

const S = CONFIG.crm.stages;
const FIELDS = ['dealname', 'dealstage', 'order_number', 'box_plan', 'first_delivery_date', 'next_delivery_date', 'alcohol_free',
  'extra_bites_for_2_more_people', 'boxes_delivered', 'pauses_used', 'pause_next_box', 'subscription_status', 'mollie_customer_id', 'mollie_mandate_id'];
const keyOf = (obj, value) => Object.keys(obj).find(k => obj[k].crm.toLowerCase() === String(value || '').trim().toLowerCase());
const yes = v => ['true', 'yes', 'ja', 'x', '1'].includes(String(v).trim().toLowerCase());
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b).toLowerCase();
const GOOD = ['paid', 'pending', 'authorized'];

// Everything we need to know about a package, read from the Brevo deal.
function readDeal(deal) {
  const p = deal.properties;
  const planKey = keyOf(CONFIG.plans, p.box_plan);
  const af = keyOf(CONFIG.alcoholFree, p.alcohol_free || 'None');
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const next = String(p.next_delivery_date || '').slice(0, 10);
  const first = String(p.first_delivery_date || '').slice(0, 10) || next;
  if (!planKey || planKey === 'single') throw new Error('Unknown package: ' + p.box_plan);
  if (!af) throw new Error('Unknown alcohol-free choice: ' + p.alcohol_free);
  if (!isDate(next) || !isDate(first)) throw new Error('Next delivery date is missing');
  const plan = CONFIG.plans[planKey];
  const delivered = Number(p.boxes_delivered || 0);
  const bites = yes(p.extra_bites_for_2_more_people);
  const price = CONFIG.price(planKey, af, bites);
  return {
    id: deal.id, order: p.order_number || p.dealname, planKey, plan, af, bites, next, first, delivered,
    pausesUsed: Number(p.pauses_used || 0), pause: yes(p.pause_next_box), customerId: p.mollie_customer_id, mandateId: p.mollie_mandate_id,
    prepaid: delivered === 0, // the first box is paid when ordering
    amount: delivered >= plan.paidBoxes ? price.freeBox : price.nextBox,
    ...CONFIG.schedule(next)
  };
}

async function runPackage(deal, today, site, io) {
  const k = readDeal(deal);
  const done = [];
  if (!k.customerId) throw new Error('Mollie customer ID is missing');
  const customer = await io.mollie.getCustomer(k.customerId);
  const L = customer.locale === 'en_US' ? 'en' : 'nl';
  const to = customer.email, name = String(customer.name || '').split(' ')[0];
  const meta = customer.metadata || {};
  const tries = (await io.mollie.customerPayments(k.customerId))
    .filter(p => p.metadata && p.metadata.delivery === k.next && ['box', 'link'].includes(p.metadata.kind));
  const settled = tries.some(p => GOOD.includes(p.status));
  const linkOpen = tries.find(p => p.metadata.kind === 'link' && p.status === 'open');
  const covered = k.prepaid || k.amount <= 0 || settled;

  const moveOn = async (reason, countPause) => {
    const next = CONFIG.nextDelivery(k.first, k.next);
    if (linkOpen) await io.mollie.cancelPayment(linkOpen.id).catch(() => {});
    await io.updateDeal(k.id, { next_delivery_date: next, pause_next_box: 'false', ...(countPause ? { pauses_used: k.pausesUsed + 1 } : {}) });
    await io.send({ to, ...io.mails.moved(L, { delivery: k.next, next, reason }), key: 'moved-' + k.id + '-' + k.next });
    done.push('skipped ' + k.next + ' (' + reason + '), next box ' + next);
    if (reason !== 'pause') await io.alertOwner('Box skipped: ' + k.order, ['The payment for the box of ' + k.next + ' was not completed.', 'The next box is planned for ' + next + '.', 'Please do not deliver on ' + k.next + '.'], 'alert-skip-' + k.id + '-' + k.next);
  };

  // 1. The day after a delivery.
  if (today > k.next) {
    if (!covered) { await moveOn('unpaid', true); return done; }
    const delivered = k.delivered + 1;
    if (delivered >= k.plan.boxes) {
      await io.updateDeal(k.id, { boxes_delivered: delivered, dealstage: S.completed, subscription_status: 'Completed' });
      done.push('package completed');
      return done;
    }
    const next = CONFIG.nextDelivery(k.first, k.next);
    await io.updateDeal(k.id, { boxes_delivered: delivered, next_delivery_date: next, pause_next_box: 'false', dealstage: S.active });
    if (delivered === k.plan.boxes - 1) await io.send({ to, ...io.mails.ending(L, { delivery: next, site }), key: 'ending-' + k.id });
    done.push('box ' + delivered + ' delivered, next box ' + next);
    return done;
  }
  if (k.prepaid) return done; // the first box needs nothing else

  // 3. Pause. Handled from the charge day on, so the customer can still change their mind before the deadline.
  if (k.pause && today > k.pauseDeadline) {
    if (settled) {
      await io.alertOwner('Pause after payment: ' + k.order, ['A pause is ticked, but the box of ' + k.next + ' is already paid or being collected.', 'Please refund it in Mollie and move the next delivery date in Brevo, or untick the pause.'], 'alert-pause-' + k.id + '-' + k.next);
      done.push('pause ticked after payment, owner informed');
      return done;
    }
    await moveOn('pause', true);
    return done;
  }

  // 2. Check-in and payment announcement.
  if (today >= k.checkin && meta.checkinFor !== k.next) {
    await io.send({
      to, key: 'checkin-' + k.id + '-' + k.next,
      ...io.mails.checkin(L, { name, slot: meta.slot, delivery: k.next, charge: k.charge, deadline: k.pauseDeadline, amount: k.amount, alcoholFree: k.af, extraBites: k.bites, url: site + '/my-box?t=' + makeToken(k.id, k.next) })
    });
    await io.mollie.updateCustomer(k.customerId, { metadata: { ...meta, checkinFor: k.next, checkinOn: today } });
    done.push('check-in sent for ' + k.next);
    return done;
  }

  // 4 and 5. Payment.
  if (covered || today < k.charge) return done;
  if (today > k.cutoff) {
    // Without any attempt it was our delay (for example the email could not be sent): no pause is used up.
    await moveOn('unpaid', tries.length > 0);
    return done;
  }
  if (!meta.checkinOn || meta.checkinOn > CONFIG.addDays(today, -7)) { done.push('waiting: announced less than 7 days ago'); return done; }

  const auto = tries.filter(p => p.metadata.kind === 'box').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  if (linkOpen) return done;
  const base = {
    amount: { currency: CONFIG.currency, value: k.amount.toFixed(2) },
    description: 'Bubbles & Bites ' + k.order + ' · ' + k.next,
    customerId: k.customerId, webhookUrl: site + '/api/mollie-webhook'
  };
  const info = { order: k.order, dealId: k.id, plan: k.planKey, delivery: k.next };
  const lastTry = auto.length ? CONFIG.todayAmsterdam(new Date(auto[auto.length - 1].createdAt)) : null;
  let useLink = auto.length >= 2;
  if (!useLink) {
    if (lastTry && today < CONFIG.addDays(lastTry, 3)) return done;
    try {
      const pay = await io.mollie.createPayment({ ...base, sequenceType: 'recurring', ...(k.mandateId ? { mandateId: k.mandateId } : {}), metadata: { ...info, kind: 'box' } }, ['box', k.id, k.next, auto.length].join('-'));
      await io.updateDeal(k.id, { payment_status: 'Pending', last_mollie_payment_id: pay.id });
      done.push('charged ' + base.amount.value + ' for ' + k.next + ' (attempt ' + (auto.length + 1) + ')');
    } catch (err) {
      if (err.status !== 422) throw err; // 422: no valid mandate any more, so ask the customer to pay
      useLink = true;
    }
  }
  if (useLink) {
    const links = tries.length - auto.length;
    const pay = await io.mollie.createPayment({ ...base, sequenceType: 'first', redirectUrl: site + '/my-box?paid=1', metadata: { ...info, kind: 'link' } }, ['link', k.id, k.next, links].join('-'));
    await io.send({ to, ...io.mails.payLink(L, { amount: k.amount, delivery: k.next, cutoff: k.cutoff, url: pay._links.checkout.href }), key: 'paylink-' + pay.id });
    done.push('payment link sent for ' + k.next);
  }
  return done;
}

// 6. Fee for a lost or damaged box. You fill in 'Lost or damaged boxes' in Brevo after the delivery.
// Next morning the customer gets an email; 7 days later the fee is charged. Until then you can stop it by setting 'Box fee date' to None.
async function runFee(deal, today, io) {
  const p = deal.properties, done = [];
  const order = p.order_number || p.dealname;
  const raw = String(p.lost_boxes || '').trim();
  const due = /^\d{4}-\d{2}-\d{2}$/.test(p.box_fee_date || '') ? p.box_fee_date : null;
  const count = raw && !/^(none|geen|0)$/i.test(raw) ? Number(raw) : 0; // not a number: reported below
  if (count === 0 && !due) return done;
  if (!p.mollie_customer_id) throw new Error('Mollie customer ID is missing, box fee not handled');

  if (due && today >= due) {
    const amount = Number(p.box_fee_amount);
    if (!(amount > 0 && amount <= CONFIG.boxFee * 12)) throw new Error('Box fee amount is not right: ' + p.box_fee_amount);
    const before = (await io.mollie.customerPayments(p.mollie_customer_id)).some(x => x.metadata && x.metadata.kind === 'fee' && x.metadata.dealId === deal.id && x.metadata.due === due);
    if (!before) {
      try {
        await io.mollie.createPayment({
          amount: { currency: CONFIG.currency, value: amount.toFixed(2) }, description: 'Bubbles & Bites ' + order + ' · box', customerId: p.mollie_customer_id,
          webhookUrl: io.site + '/api/mollie-webhook', sequenceType: 'recurring', ...(p.mollie_mandate_id ? { mandateId: p.mollie_mandate_id } : {}),
          metadata: { order, dealId: deal.id, kind: 'fee', due }
        }, ['fee', deal.id, due].join('-'));
        done.push('box fee charged: ' + amount.toFixed(2));
      } catch (err) {
        if (err.status !== 422) throw err; // 422: no valid mandate any more
        await io.alertOwner('Box fee not charged: ' + order, ['Automatic payment is not possible for this customer.', 'Please send a payment link of ' + amount.toFixed(2) + ' euro from Mollie.'], 'fee-link-' + deal.id + '-' + due);
        done.push('box fee: no automatic payment possible, owner informed');
      }
    }
    await io.updateDeal(deal.id, { box_fee_date: 'None', box_fee_amount: '0' });
    return done;
  }

  if (count !== 0 && !due) { // a second report waits until the first fee is charged
    if (!Number.isInteger(count) || count < 1 || count > 12) throw new Error("'Lost or damaged boxes' is not a whole number: " + raw);
    const customer = await io.mollie.getCustomer(p.mollie_customer_id);
    const date = CONFIG.addDays(today, 7), amount = count * CONFIG.boxFee;
    await io.send({ to: customer.email, ...io.mails.boxFee(customer.locale === 'en_US' ? 'en' : 'nl', { name: String(customer.name || '').split(' ')[0], count, amount, date }), key: ['boxfee', deal.id, date].join('-') });
    await io.updateDeal(deal.id, { lost_boxes: '0', box_fee_date: date, box_fee_amount: amount.toFixed(2) });
    done.push('box fee announced: ' + amount.toFixed(2) + ' on ' + date);
  }
  return done;
}

// In rehearsal mode (BILLING_ENABLED is not "true") nothing is charged, sent or changed; the report shows what would happen.
function rehearsal(io) {
  const no = async () => {};
  return { ...io, updateDeal: no, send: no, alertOwner: no, mollie: { ...io.mollie, updateCustomer: no, cancelPayment: no, createPayment: async () => ({ id: 'tr_rehearsal', _links: { checkout: { href: '' } } }) } };
}

async function runAll(today, site, io, live) {
  const use = live ? io : rehearsal(io);
  const report = [];
  for (const deal of await io.activePackages([S.paid, S.active], FIELDS)) {
    const label = (deal.properties && deal.properties.order_number) || deal.id;
    try {
      const done = await runPackage(deal, today, site, use);
      if (done.length) report.push({ order: label, done });
    } catch (err) {
      report.push({ order: label, error: err.message });
    }
  }
  for (const deal of await io.deals([S.paid, S.active, S.completed, S.canceled])) {
    const label = deal.properties.order_number || deal.id;
    try {
      if (same(deal.properties.box_plan, CONFIG.plans.single.crm)) continue; // a Single Box belongs to the customer
      const done = await runFee(deal, today, { ...use, site });
      if (done.length) report.push({ order: label, done });
    } catch (err) {
      report.push({ order: label, error: err.message });
    }
  }
  const errors = report.filter(r => r.error);
  if (live && errors.length) {
    await io.alertOwner('Please check ' + errors.length + ' package(s)', errors.map(e => e.order + ': ' + e.error), 'errors-' + today).catch(e => console.error(e.message));
  }
  return report;
}
module.exports = { runAll, runPackage, readDeal, FIELDS };
