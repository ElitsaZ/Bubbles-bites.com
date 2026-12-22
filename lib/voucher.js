// Friends voucher. The code lives in Vercel (FRIENDS_CODE), never in this public repository.
const CONFIG = require('./config.js');
const { mollie } = require('./services.js');
const { same } = require('./token.js');

const norm = v => String(v || '').trim().toUpperCase();
function validCode(code) {
  const real = norm(process.env.FRIENDS_CODE);
  return !!real && !!norm(code) && same(norm(code), real);
}

// Voucher payments that hold one of the boxes. Mollie is the counter:
// paid boxes and payments still in progress count; failed, cancelled, expired and fully refunded ones do not.
async function holders() {
  const list = await mollie.recentPayments();
  return list
    .filter(p => p.metadata && p.metadata.voucher === 'friends' && ['paid', 'open', 'pending', 'authorized'].includes(p.status))
    .filter(p => !(p.amountRefunded && Number(p.amountRefunded.value) >= Number(p.amount.value)));
}
const left = async () => Math.max(0, CONFIG.friends.limit - (await holders()).length);

// Checked again right after creating a payment. Two friends ordering in the same second may both be
// asked to try again, but the limit is never passed.
const withinLimit = async () => (await holders()).length <= CONFIG.friends.limit;
module.exports = { validCode, left, withinLimit };
