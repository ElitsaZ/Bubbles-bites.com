// The order page asks this after the customer returns from Mollie.
// It also updates HubSpot, in case the webhook has not arrived yet (for example on a protected preview link).

const { syncPayment } = require('../lib/sync.js');
const { mollie, siteUrl } = require('../lib/services.js');

module.exports = async (req, res) => {
  const id = String((req.query && req.query.payment) || '');
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ error: 'bad_payment' });
  try {
    res.setHeader('Cache-Control', 'no-store');
    const p = await mollie.getPayment(id);
    // Nothing to record while the payment is still running.
    if (!['open', 'pending', 'authorized'].includes(p.status)) {
      // The customer should see the real result, even when updating the CRM or sending the email fails.
      await syncPayment(id, siteUrl(req)).catch(err => console.error('Sync failed for', id, err.message));
    }
    res.status(200).json({ status: p.status, order: (p.metadata && p.metadata.order) || null });
  } catch (err) {
    console.error('Status check failed for', id, err.message);
    res.status(502).json({ error: 'unavailable' });
  }
};
