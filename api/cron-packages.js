// Vercel calls this once a day. Only Vercel knows CRON_SECRET, so nobody else can start it.
const CONFIG = require('../lib/config.js');
const services = require('../lib/services.js');
const email = require('../lib/email.js');
const mails = require('../lib/mails.js');
const { runAll } = require('../lib/billing.js');
const { same } = require('../lib/token.js');

module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !same(req.headers.authorization || '', 'Bearer ' + secret)) return res.status(401).json({ error: 'unauthorized' });
  const live = process.env.BILLING_ENABLED === 'true';
  if (live && !email.ready()) {
    console.error('Billing stopped: email is not set up, and we never charge without announcing it.');
    return res.status(500).json({ error: 'email_not_configured' });
  }
  try {
    const io = { mollie: services.mollie, updateDeal: services.updateDealStrict, activePackages: services.activePackages, deals: services.deals, send: email.send, alertOwner: email.alertOwner, mails };
    const report = await runAll(CONFIG.todayAmsterdam(), process.env.SITE_URL || 'https://www.bubbles-bites.com', io, live);
    console.log((live ? 'Packages' : 'REHEARSAL, nothing charged or sent'), JSON.stringify(report));
    res.status(200).json({ live, report });
  } catch (err) {
    console.error('Package run failed', err.message, JSON.stringify(err.body || {}));
    if (live) await email.alertOwner('The daily package run failed', [err.message], 'run-' + CONFIG.todayAmsterdam()).catch(() => {});
    res.status(500).json({ error: 'failed' });
  }
};
