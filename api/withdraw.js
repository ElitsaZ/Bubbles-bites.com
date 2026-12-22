// Withdrawal button (required for Dutch webshops since 19 June 2026). No account needed.
// We only answer "received" when the emails really went out.
const crypto = require('crypto');
const email = require('../lib/email.js');
const mails = require('../lib/mails.js');
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body || {};
  if (b.website) return res.status(200).json({ ok: true }); // hidden field, only filled in by bots
  const L = b.lang === 'en' ? 'en' : 'nl';
  const o = { name: clean(b.name, 60), email: clean(b.email, 120).toLowerCase(), order: clean(b.order, 20).toUpperCase() };
  const scope = b.scope === 'bottle' ? 'bottle' : 'all';
  o.what = { nl: { all: 'De hele bestelling', bottle: 'Alleen de fles' }, en: { all: 'The whole order', bottle: 'Only the bottle' } }[L][scope];
  const bad = [];
  if (!o.name || /https?:|www\./i.test(o.name)) bad.push('name');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) bad.push('email');
  if (!/^BB-\d{6}-[0-9A-F]{4}$/.test(o.order)) bad.push('order');
  if (bad.length) return res.status(400).json({ error: 'invalid', fields: bad });
  o.when = new Intl.DateTimeFormat(L === 'en' ? 'en-GB' : 'nl-NL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Amsterdam' }).format(new Date());
  try {
    const id = crypto.createHash('sha256').update([o.order, o.email, scope, o.when].join('|')).digest('hex').slice(0, 24);
    await email.alertOwner('Withdrawal: ' + o.order, ['Name: ' + o.name, 'Email: ' + o.email, 'What: ' + o.what, 'Received: ' + o.when,
      'Check that the name and email match the order. For a package: set Subscription status to Canceled in HubSpot, so nothing more is charged.', 'Refund within 14 days.'], 'wd-owner-' + id);
    await email.send({ to: o.email, ...mails.withdrawal(L, o), key: 'wd-' + id });
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Withdrawal not sent', o.order, err.message);
    res.status(502).json({ error: 'unavailable' });
  }
};
