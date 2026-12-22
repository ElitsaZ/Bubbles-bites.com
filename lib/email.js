// Sends email through Resend (RESEND_API_KEY in Vercel). Each email has a key, so it is never sent twice.
const FROM = () => process.env.MAIL_FROM || 'Bubbles & Bites <info@bubbles-bites.com>';
const OWNER = () => process.env.OWNER_EMAIL || 'info@bubbles-bites.com';
const ready = () => !!process.env.RESEND_API_KEY;

async function send({ to, subject, html, text, key }) {
  if (!ready()) throw new Error('RESEND_API_KEY is not set in Vercel');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.RESEND_API_KEY, ...(key ? { 'Idempotency-Key': key } : {}) },
    body: JSON.stringify({ from: FROM(), to: [to], reply_to: 'info@bubbles-bites.com', subject, html, text })
  });
  if (!res.ok) throw new Error('Email not sent: ' + res.status + ' ' + (await res.text()).slice(0, 300));
}
// Short note to Elitsa & Pavel.
const alertOwner = (subject, lines, key) => send({
  to: OWNER(), subject: '[Bubbles & Bites] ' + subject, text: lines.join('\n'), key,
  html: lines.map(l => '<p>' + esc(l) + '</p>').join('')
});
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
module.exports = { send, alertOwner, esc, ready };
