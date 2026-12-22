// The order page asks here whether a voucher code is valid and how many boxes are left.
const CONFIG = require('../lib/config.js');
const { validCode, left } = require('../lib/voucher.js');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!validCode(req.body && req.body.code)) return res.status(200).json({ status: 'invalid' });
  if (!CONFIG.friendsOpen()) return res.status(200).json({ status: 'closed' });
  try {
    const n = await left();
    res.status(200).json({ status: n > 0 ? 'ok' : 'full', left: n });
  } catch (err) {
    console.error('Voucher check failed', err.message);
    res.status(502).json({ error: 'unavailable' });
  }
};
