// Brevo as CRM: one contact per customer, one deal per order.
// The rest of the code only knows our own field names; this file translates them to Brevo.
// Missing deal and contact fields are created automatically. Only the pipeline with its five stages is made by hand.
// Every own field is a text field in Brevo: text is saved and read back exactly as we send it (dates as 2027-01-15).
const CONFIG = require('./config.js');
const API = 'https://api.brevo.com/v3';

const DEAL = {
  order_number: 'Order number', box_plan: 'Package', first_delivery_date: 'First delivery', next_delivery_date: 'Next delivery',
  delivery_slot: 'Delivery slot', delivery_address: 'Delivery address', delivery_phone: 'Phone', delivery_notes: 'Delivery notes',
  alcohol_free: 'Alcohol-free', extra_bites_for_2_more_people: 'Extra bites', allergies: 'Allergies', n18_confirmed: '18+ confirmed',
  first_payment_amount: 'First payment', payment_status: 'Payment status', subscription_status: 'Package status',
  boxes_delivered: 'Boxes delivered', pauses_used: 'Pauses used', pause_next_box: 'Pause next box',
  lost_boxes: 'Lost or damaged boxes', box_fee_date: 'Box fee date', box_fee_amount: 'Box fee amount',
  mollie_customer_id: 'Mollie customer', mollie_mandate_id: 'Mollie mandate', last_mollie_payment_id: 'Last Mollie payment'
};
const CONTACT = {
  firstname: ['FIRSTNAME', 'VOORNAAM'], lastname: ['LASTNAME', 'ACHTERNAAM'], phone: ['PHONE_NUMBER'], address: ['STREET'], house_number: ['HOUSE_NUMBER'],
  house_number_addition: ['HOUSE_ADDITION'], zip: ['POSTCODE'], city: ['CITY'], address_source: ['ADDRESS_SOURCE'], delivery_notes: ['DELIVERY_NOTES']
};

async function call(method, path, data) {
  if (!process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY is not set in Vercel');
  const res = await fetch(API + path, {
    method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'api-key': process.env.BREVO_API_KEY },
    ...(data ? { body: JSON.stringify(data) } : {})
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = { raw: text.slice(0, 300) }; }
  if (!res.ok) throw Object.assign(new Error('Brevo ' + method + ' ' + path.split('?')[0] + ': ' + ((body && body.message) || res.status)), { status: res.status, body });
  return body;
}
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// ---------- Setup: read once per server start, create what is missing ----------
let setupPromise;
function setup() {
  if (!setupPromise) setupPromise = readSetup().catch(err => { setupPromise = null; throw err; });
  return setupPromise;
}
async function readSetup() {
  const wanted = Object.values(CONFIG.crm.stages);
  const list = [].concat(await call('GET', '/crm/pipeline/details/all') || []);
  const fits = list.filter(p => wanted.every(w => (p.stages || []).some(s => same(s.name, w))));
  const pipe = fits.find(p => same(p.pipeline_name, CONFIG.crm.pipeline)) || fits[0];
  if (!pipe) throw new Error('No pipeline in Brevo has all these stages: ' + wanted.join(', '));
  const stageId = {}, stageName = {};
  for (const w of wanted) { const s = pipe.stages.find(x => same(x.name, w)); stageId[w] = s.id; stageName[s.id] = w; }

  const readDealFields = async () => {
    const attrs = [].concat(await call('GET', '/crm/attributes/deals') || []), names = {};
    for (const key in DEAL) { const a = attrs.find(x => same(x.label, DEAL[key])); if (a) names[key] = a.internalName; }
    return names;
  };
  let fields = await readDealFields();
  const missing = Object.keys(DEAL).filter(k => !fields[k]);
  if (missing.length) {
    for (const k of missing) await call('POST', '/crm/attributes', { attributeType: 'text', label: DEAL[k], objectType: 'deals' }).catch(e => console.warn('Could not create deal field', DEAL[k], e.message));
    fields = await readDealFields();
  }
  const still = Object.keys(DEAL).filter(k => !fields[k]);
  if (still.length) console.error('Deal fields missing in Brevo:', still.map(k => DEAL[k]).join(', '));

  const have = ((await call('GET', '/contacts/attributes') || {}).attributes || []).map(a => a.name);
  const contact = {};
  for (const k in CONTACT) {
    contact[k] = CONTACT[k].find(n => have.includes(n));
    if (contact[k]) continue;
    try { await call('POST', '/contacts/attributes/normal/' + CONTACT[k][0], { type: 'text' }); contact[k] = CONTACT[k][0]; }
    catch (e) { console.warn('Could not create contact field', CONTACT[k][0], e.message); }
  }
  return { pipeline: pipe.pipeline, stageId, stageName, fields, contact };
}

// ---------- Translate ----------
function toBrevo(s, props) {
  const attributes = {}, unknown = [];
  let name;
  for (const [k, v] of Object.entries(props)) {
    if (k === 'dealname') name = String(v);
    else if (k === 'pipeline') attributes.pipeline = s.pipeline;
    else if (k === 'dealstage') attributes.deal_stage = s.stageId[v];
    else if (k === 'amount') attributes.amount = Number(v);
    else if (s.fields[k]) attributes[s.fields[k]] = String(v == null ? '' : v);
    else unknown.push(k);
  }
  if (attributes.deal_stage) attributes.pipeline = s.pipeline; // Brevo wants both when a stage changes
  return { name, attributes, unknown };
}
function fromBrevo(s, deal) {
  const a = deal.attributes || {};
  const properties = { dealname: a.deal_name, amount: a.amount, dealstage: s.stageName[a.deal_stage] || a.deal_stage };
  for (const k in s.fields) if (a[s.fields[k]] != null) properties[k] = String(a[s.fields[k]]);
  return { id: deal.id, properties };
}

// ---------- The functions the rest of the code uses ----------
async function upsertContact(props) {
  const s = await setup();
  const attributes = {};
  for (const k in CONTACT) if (props[k] != null && s.contact[k]) attributes[s.contact[k]] = String(props[k]);
  const r = await call('POST', '/contacts', { email: props.email, attributes, updateEnabled: true, getId: true });
  if (r && r.id) return r.id;
  return (await call('GET', '/contacts/' + encodeURIComponent(props.email) + '?identifierType=email_id')).id;
}

async function createDeal(props, contactId) {
  const s = await setup();
  const { name, attributes, unknown } = toBrevo(s, props);
  if (unknown.length) console.warn('Not saved in Brevo:', unknown.join(', '));
  const linkedContactsIds = [Number(contactId)];
  try {
    return (await call('POST', '/crm/deals', { name, attributes, linkedContactsIds })).id;
  } catch (err) {
    if (err.status !== 400) throw err;
    // One refused field must never cost us an order: create the deal first, then add the fields one by one.
    console.warn('Brevo refused the deal, trying again field by field:', err.message);
    const { pipeline, deal_stage, ...rest } = attributes;
    const id = (await call('POST', '/crm/deals', { name, attributes: { pipeline, deal_stage }, linkedContactsIds })).id;
    await oneByOne(id, rest);
    return id;
  }
}
async function oneByOne(id, attributes) {
  for (const [k, v] of Object.entries(attributes)) {
    await call('PATCH', '/crm/deals/' + id, { attributes: { [k]: v } }).catch(e => console.error('Field not saved in Brevo', id, k, e.message));
  }
}

async function getDeal(id) {
  const s = await setup();
  return fromBrevo(s, await call('GET', '/crm/deals/' + encodeURIComponent(id)));
}

async function updateDeal(id, props) {
  const { attributes, unknown } = toBrevo(await setup(), props);
  if (unknown.length) console.warn('Not saved in Brevo:', unknown.join(', '));
  try { await call('PATCH', '/crm/deals/' + id, { attributes }); }
  catch (err) {
    if (err.status !== 400) throw err;
    const { pipeline, deal_stage, ...rest } = attributes;
    if (deal_stage) await call('PATCH', '/crm/deals/' + id, { attributes: { pipeline, deal_stage } }); // the stage must succeed
    await oneByOne(id, rest);
  }
}

// Same, but reads the deal back and fails when a value was not saved.
// Used for billing, where a skipped field could mean a double charge.
async function updateDealStrict(id, props) {
  const { attributes, unknown } = toBrevo(await setup(), props);
  if (unknown.length) throw new Error('Fields missing in Brevo: ' + unknown.map(k => DEAL[k] || k).join(', '));
  await call('PATCH', '/crm/deals/' + id, { attributes });
  let wrong = [];
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise(r => setTimeout(r, 300 * i));
    const now = (await getDeal(id)).properties;
    wrong = Object.keys(props).filter(k => !['pipeline', 'dealname'].includes(k) && String(now[k] == null ? '' : now[k]) !== String(props[k]));
    if (!wrong.length) return;
  }
  throw new Error('Not saved in Brevo: ' + wrong.map(k => DEAL[k] || k).join(', '));
}

// All package deals in the given stages. Fetched per stage and checked again here.
async function deals(stages) {
  const s = await setup(), out = new Map();
  for (const stage of stages) {
    for (let offset = 0; ; offset += 50) {
      const q = new URLSearchParams({ 'filters[attributes.pipeline]': s.pipeline, 'filters[attributes.deal_stage]': s.stageId[stage], limit: '50', offset: String(offset), sort: 'asc' });
      const items = ((await call('GET', '/crm/deals?' + q)) || {}).items || [];
      for (const d of items.map(x => fromBrevo(s, x))) if (d.properties.dealstage === stage) out.set(d.id, d);
      if (items.length < 50) break;
      if (offset > 20000) throw new Error('Too many deals in Brevo stage ' + stage);
    }
  }
  return [...out.values()];
}
const activePackages = async stages => (await deals(stages)).filter(d => same(d.properties.subscription_status, 'Active'));

module.exports = { upsertContact, createDeal, getDeal, updateDeal, updateDealStrict, activePackages, deals };
