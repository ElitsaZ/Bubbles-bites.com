// Small helpers for Mollie; the CRM (Brevo) is in crm.js. Keys come from Vercel environment variables, never from this file.

const crm = require('./crm.js');
const MOLLIE = 'https://api.mollie.com/v2';

async function call(url, opts, token) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts && opts.headers) }
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = { raw: text }; }
  if (!res.ok) {
    const err = new Error((body && (body.message || body.detail)) || ('HTTP ' + res.status));
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

// ---------- Mollie ----------

function mollieKey() {
  const k = process.env.MOLLIE_API_KEY;
  if (!k) throw new Error('MOLLIE_API_KEY is not set in Vercel');
  return k;
}

async function pages(path) {
  const out = [];
  let url = MOLLIE + path;
  for (let i = 0; url && i < 8; i++) {
    const r = await call(url, { method: 'GET' }, mollieKey());
    out.push(...((r._embedded && r._embedded.payments) || []));
    url = r._links && r._links.next && r._links.next.href;
  }
  return out;
}

// What customers may pay with. Bank transfer is left out on purpose: it takes days, and the box would already be on its way.
const METHODS = ['ideal', 'creditcard', 'applepay'];
async function payMethods(sequenceType, value) {
  try {
    const q = new URLSearchParams({ sequenceType, 'amount[value]': value, 'amount[currency]': 'EUR', includeWallets: 'applepay' });
    const r = await call(MOLLIE + '/methods?' + q, { method: 'GET' }, mollieKey());
    const on = r._embedded.methods.map(m => m.id);
    const use = METHODS.filter(m => on.includes(m));
    if (use.length) return use;
  } catch (err) { console.warn('Could not read payment methods', err.message); }
  return undefined; // Mollie then shows everything that is switched on
}

const mollie = {
  payMethods,
  createCustomer: data => call(MOLLIE + '/customers', { method: 'POST', body: JSON.stringify(data) }, mollieKey()),
  getCustomer: id => call(MOLLIE + '/customers/' + encodeURIComponent(id), { method: 'GET' }, mollieKey()),
  updateCustomer: (id, data) => call(MOLLIE + '/customers/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(data) }, mollieKey()),
  // An idempotency key makes sure the same charge is never created twice.
  createPayment: (data, key) => call(MOLLIE + '/payments', { method: 'POST', body: JSON.stringify(data), headers: key ? { 'Idempotency-Key': key } : {} }, mollieKey()),
  updatePayment: (id, data) => call(MOLLIE + '/payments/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(data) }, mollieKey()),
  cancelPayment: id => call(MOLLIE + '/payments/' + encodeURIComponent(id), { method: 'DELETE' }, mollieKey()),
  customerPayments: id => pages('/customers/' + encodeURIComponent(id) + '/payments?limit=250'),
  recentPayments: () => pages('/payments?limit=250'),
  getPayment: id => call(MOLLIE + '/payments/' + encodeURIComponent(id), { method: 'GET' }, mollieKey())
};

// Public address of this deployment (live site or preview link).
function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return 'https://' + host;
}

module.exports = { ...crm, mollie, siteUrl };
