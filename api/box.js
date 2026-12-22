// "Your next box" page: shows the box and saves changes. Only works with the signed link from the email.
const CONFIG = require('../lib/config.js');
const { getDeal, updateDealStrict, mollie, siteUrl } = require('../lib/services.js');
const { readToken } = require('../lib/token.js');
const { readDeal, FIELDS } = require('../lib/billing.js');
const email = require('../lib/email.js');
const mails = require('../lib/mails.js');

const MAX_PAUSES = { three: 1, yearly: 2 };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'method' });
  try {
    const token = req.method === 'GET' ? req.query.t : (req.body || {}).t;
    const link = readToken(token);
    if (!link) return res.status(400).json({ error: 'link' });
    const deal = await getDeal(link.dealId, FIELDS);
    const stages = CONFIG.hubspot.stages;
    if (deal.properties.subscription_status !== 'Active' || ![stages.paid, stages.active].includes(deal.properties.dealstage)) return res.status(410).json({ error: 'expired' });
    let k = readDeal(deal);
    if (k.next !== link.delivery) return res.status(410).json({ error: 'expired' });
    const open = CONFIG.todayAmsterdam() <= k.pauseDeadline;
    const canPause = k.pausesUsed < MAX_PAUSES[k.planKey];

    if (req.method === 'POST') {
      const b = req.body || {};
      if (!open) return res.status(409).json({ error: 'deadline' });
      if (!Object.prototype.hasOwnProperty.call(CONFIG.alcoholFree, b.alcoholFree)) return res.status(400).json({ error: 'invalid' });
      const pause = b.pause === true;
      if (pause && !canPause) return res.status(409).json({ error: 'no_pauses' });
      const props = {
        alcohol_free: CONFIG.alcoholFree[b.alcoholFree].hubspot,
        extra_bites_for_2_more_people: b.extraBites === true ? 'true' : 'false',
        pause_next_box: pause ? 'true' : 'false'
      };
      await updateDealStrict(k.id, props);
      k = readDeal({ id: deal.id, properties: { ...deal.properties, ...props } });
      try {
        const c = await mollie.getCustomer(k.customerId);
        const L = c.locale === 'en_US' ? 'en' : 'nl';
        await email.send({ to: c.email, ...mails.changed(L, { pause, delivery: k.next, deadline: k.pauseDeadline, charge: k.charge, amount: k.amount, alcoholFree: k.af, extraBites: k.bites, url: siteUrl(req) + '/my-box?t=' + token }) });
      } catch (err) { console.error('Change saved, email not sent', k.order, err.message); }
    }
    const p = CONFIG.plans[k.planKey];
    res.status(200).json({
      plan: k.planKey, box: k.delivered + 1, boxes: p.boxes, delivery: k.next, deadline: k.pauseDeadline, charge: k.charge,
      alcoholFree: k.af, extraBites: k.bites, pause: k.pause, amount: k.amount, free: k.delivered >= p.paidBoxes, open, canPause
    });
  } catch (err) {
    console.error('Box page failed', err.message);
    res.status(502).json({ error: 'unavailable' });
  }
};
