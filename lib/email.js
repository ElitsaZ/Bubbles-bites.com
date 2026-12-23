// Sends email through Brevo (BREVO_API_KEY in Vercel). Each email has a key, so a double request does not send it twice.
const crypto = require('crypto');
const SENDER = { name: 'Bubbles & Bites', email: 'info@bubbles-bites.com' };
const OWNER = () => process.env.OWNER_EMAIL || 'info@bubbles-bites.com';
const ready = () => !!process.env.BREVO_API_KEY;

// Brevo wants the key in UUID form.
const uuid = key => crypto.createHash('sha256').update(key).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5');

async function send({ to, subject, html, text, key }) {
  if (!ready()) throw new Error('BREVO_API_KEY is not set in Vercel');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'api-key': process.env.BREVO_API_KEY },
    body: JSON.stringify({ sender: SENDER, to: [{ email: to }], replyTo: SENDER, subject, htmlContent: html, textContent: text, ...(key ? { headers: { idempotencyKey: uuid(key) } } : {}) })
  });
  if (res.ok) return;
  const body = await res.text();
  if (key && /idempotency/i.test(body) && /already/i.test(body)) return; // this email was already sent
  throw new Error('Email not sent: ' + res.status + ' ' + body.slice(0, 300));
}
// Short note to Elitsa & Pavel.
const alertOwner = (subject, lines, key) => send({
  to: OWNER(), subject: '[Bubbles & Bites] ' + subject, text: lines.join('\n'), key,
  html: lines.map(l => '<p>' + esc(l) + '</p>').join('')
});
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
module.exports = { send, alertOwner, esc, ready };
