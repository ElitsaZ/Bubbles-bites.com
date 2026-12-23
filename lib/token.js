// Signed links, so only the person who received the email can change that box.
const crypto = require('crypto');
const secret = () => {
  const s = process.env.LINK_SECRET;
  if (!s || s.length < 16) throw new Error('LINK_SECRET is not set in Vercel (at least 16 characters)');
  return s;
};
const sign = text => crypto.createHmac('sha256', secret()).update(text).digest('base64url').slice(0, 32);

function makeToken(dealId, delivery) {
  const body = dealId + '.' + delivery;
  return body + '.' + sign(body);
}
function readToken(token) {
  const m = /^([A-Za-z0-9-]{1,40})\.(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{32})$/.exec(String(token || ''));
  if (!m) return null;
  const good = Buffer.from(sign(m[1] + '.' + m[2]));
  return crypto.timingSafeEqual(good, Buffer.from(m[3])) ? { dealId: m[1], delivery: m[2] } : null;
}
function same(a, b) {
  const h = x => crypto.createHash('sha256').update(String(x)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}
module.exports = { makeToken, readToken, same };
