// Reads a payment from Mollie and writes its result to the Brevo deal.
// Used by the Mollie webhook and when the customer comes back from paying.
// Safe to run more than once for the same payment.

const CONFIG = require('./config.js');
const { mollie, getDeal, updateDeal } = require('./services.js');
const email = require('./email.js');
const mails = require('./mails.js');

const STATUS = { paid: 'Paid', failed: 'Failed', expired: 'Expired', canceled: 'Canceled', open: 'Pending', pending: 'Pending', authorized: 'Pending' };

// Order confirmation, once, and only after the first payment succeeded.
async function confirmOrder(p, meta, site) {
  if (p.status !== 'paid' || meta.mailed || !meta.email) return;
  if (!email.ready()) return console.warn('No confirmation email for', meta.order, ': BREVO_API_KEY is not set');
  const L = meta.lang === 'en' ? 'en' : 'nl';
  const percent = meta.voucher ? CONFIG.friendsPercent(meta.af) : 0;
  const price = CONFIG.price(meta.plan, meta.af, meta.bites === true, percent);
  await email.send({
    to: meta.email, key: 'confirm-' + p.id,
    ...mails.confirmation(L, { order: meta.order, name: meta.name, plan: meta.plan, alcoholFree: meta.af, extraBites: meta.bites === true, firstDelivery: meta.firstDelivery, slot: meta.slot, amount: Number(p.amount.value), nextBox: price.nextBox, percent, discount: price.discount, site })
  });
  await mollie.updatePayment(p.id, { metadata: { ...meta, mailed: true } }).catch(e => console.warn('Could not mark as mailed', p.id, e.message));
}

async function syncPayment(paymentId, site) {
  const p = await mollie.getPayment(paymentId);
  const meta = p.metadata || {};
  if (!meta.dealId) return { status: p.status, order: meta.order || null };

  // Orders from before the move to Brevo live in HubSpot (short numeric id). Their payments still work; there is no deal to update here.
  if (/^\d{1,15}$/.test(String(meta.dealId))) {
    if (!meta.kind) await confirmOrder(p, meta, site);
    return { status: p.status, order: meta.order || null };
  }

  // Fee for a lost or damaged box: never touches the box itself.
  if (meta.kind === 'fee') {
    if (p.status === 'failed' && email.ready()) await email.alertOwner('Box fee not paid: ' + meta.order, ['Payment ' + p.id + ' of ' + p.amount.value + ' euro failed.', 'Please contact the customer.'], 'fee-failed-' + p.id);
    return { status: p.status, order: meta.order || null };
  }

  const props = {
    payment_status: STATUS[p.status] || 'Pending',
    last_mollie_payment_id: p.id
  };
  if (p.customerId) props.mollie_customer_id = p.customerId;
  if (p.mandateId) props.mollie_mandate_id = p.mandateId;

  // Later boxes of a package: only record the result. The daily run decides what happens next.
  if (meta.kind) {
    const running = await getDeal(meta.dealId, ['next_delivery_date']);
    const current = String((running.properties && running.properties.next_delivery_date) || '').slice(0, 10) === meta.delivery;
    if (current) await updateDeal(meta.dealId, props);
    const today = CONFIG.todayAmsterdam();
    const lateFail = p.status === 'failed' && today > CONFIG.schedule(meta.delivery).cutoff;
    const latePaid = p.status === 'paid' && !current && today <= meta.delivery;
    if (email.ready() && (lateFail || latePaid)) {
      await email.alertOwner((lateFail ? 'Payment failed late: ' : 'Paid for a skipped box: ') + meta.order,
        ['Box of ' + meta.delivery + ', payment ' + p.id + ', ' + p.amount.value + ' euro.', lateFail ? 'The box may already be delivered or on its way. Please contact the customer.' : 'This box was already skipped. Please deliver it after all, or refund it in Mollie.'], 'late-' + p.id);
    }
    return { status: p.status, order: meta.order || null };
  }

  const stages = CONFIG.crm.stages;
  // Only move the deal on while it is still waiting for this first payment,
  // so a later call never undoes progress you made in Brevo.
  const deal = await getDeal(meta.dealId, ['dealstage']);
  const waiting = deal && deal.properties && deal.properties.dealstage === stages.awaitingPayment;
  if (!waiting) {
    await updateDeal(meta.dealId, props);
    await confirmOrder(p, meta, site);
    return { status: p.status, order: meta.order || null };
  }
  if (p.status === 'paid') {
    props.dealstage = stages.paid;
    if (meta.plan && meta.plan !== 'single') {
      props.subscription_status = 'Active';
      props.next_delivery_date = meta.firstDelivery;
      props.boxes_delivered = 0;
      props.pauses_used = 0;
      props.pause_next_box = 'false';
    }
  } else if (['failed', 'expired', 'canceled'].includes(p.status)) {
    props.dealstage = stages.canceled;
  }

  await updateDeal(meta.dealId, props);
  await confirmOrder(p, meta, site);
  return { status: p.status, order: meta.order || null };
}

module.exports = { syncPayment };
