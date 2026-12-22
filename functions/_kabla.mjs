// Official receipts through Kabla (https://kabla.co.il/docs/api). KABLA_API_KEY is a Cloudflare secret.
// A receipt cannot be deleted, only cancelled by a second document: never issue one without an explicit
// request from the owner, and never twice for the same order.
const API = 'https://kabla.co.il/api/v1';
export const METHODS = ['bit', 'transfer']; // the only two values shown in Kabla's documentation
const REPLAY_HOURS = 23;                    // Kabla replays an Idempotency-Key for 24 hours

export const hasKabla = env => /^[\x21-\x7e]{16,300}$/.test(String(env.KABLA_API_KEY || '').trim());

// {status, body}; status 0 = no usable answer, so the outcome is unknown.
async function call(env, method, path, body, key) {
  try {
    const r = await fetch(API + path, {method, redirect: 'manual', signal: AbortSignal.timeout(20000), headers: {
      authorization: 'Bearer ' + String(env.KABLA_API_KEY).trim(), accept: 'application/json',
      ...(body ? {'content-type': 'application/json'} : {}), ...(key ? {'idempotency-key': key} : {})}, ...(body ? {body} : {})});
    return {status: r.status, body: await r.json().catch(() => null)};
  } catch { return {status: 0, body: null}; }
}
const reason = r => r.status === 402 ? 'kabla_subscription' : r.status === 401 ? 'kabla_key' : r.status === 403 ? 'kabla_scope' :
  r.status === 429 ? 'kabla_limit' : r.status === 400 || r.status === 422 ? 'kabla_refused' : 'kabla_unavailable';
const refused = status => status >= 400 && status < 500 && status !== 408;

export async function kablaStatus(env) {
  if (!hasKabla(env)) return {configured: false};
  const r = await call(env, 'GET', '/business/me');
  if (r.status !== 200 || !r.body) return {configured: true, ok: false, error: reason(r)};
  const b = r.body.business || r.body.data || r.body;
  return {configured: true, ok: true, sandbox: b.isSandbox === true, name: typeof b.name === 'string' ? b.name.slice(0, 120) : null};
}

async function send(env, documentId, email, key) {
  const r = await call(env, 'POST', `/documents/${encodeURIComponent(documentId)}/send`, JSON.stringify({to: email}), key);
  return r.status >= 200 && r.status < 300 && r.body?.ok !== false;
}
const emailOk = v => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const out = (status, body) => ({status, body});

export async function issueReceipt(env, input) {
  if (!hasKabla(env)) return out(503, {error: 'kabla_missing'});
  if (!input || typeof input !== 'object' || typeof input.order_id !== 'string' || !uuid.test(input.order_id)) return out(400, {error: 'invalid_order_id'});
  const email = String(input.email ?? '').trim();
  if (email && !emailOk(email)) return out(400, {error: 'invalid_email'});
  const db = env.CRM_DB, id = input.order_id;
  let order = await db.prepare('SELECT * FROM crm_orders WHERE id=?').bind(id).first();
  if (!order) return out(404, {error: 'order_not_found'});
  if (order.kabla_document_id || order.receipt_number) return out(409, {error: 'receipt_exists'});

  const retry = !!order.kabla_key;
  if (retry) {
    const age = Date.now() - Date.parse(order.kabla_requested_at);
    // Too old to be replayed: a new call could create a second receipt.
    if (!(age < REPLAY_HOURS * 3600e3)) return out(409, {error: 'receipt_check_manually'});
  } else {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 200) return out(400, {error: 'invalid_name'});
    if (!METHODS.includes(input.method)) return out(400, {error: 'invalid_method'});
    if (order.status === 'cancelled') return out(409, {error: 'order_cancelled'});
    if (!(order.amount_agorot > 0)) return out(409, {error: 'amount_missing'});
    // The confirmed amount must be the stored one: the page may have been open for a while.
    if (input.amount_agorot !== order.amount_agorot) return out(409, {error: 'amount_changed'});
    const amount = order.amount_agorot / 100;
    const body = JSON.stringify({customer: {name}, items: [{description: order.title, quantity: 1, unitPrice: amount}], payments: [{method: input.method, amount}]});
    order = await db.prepare('UPDATE crm_orders SET kabla_key=?,kabla_request=?,kabla_requested_at=? WHERE id=? AND kabla_key IS NULL AND kabla_document_id IS NULL AND receipt_number IS NULL AND amount_agorot=? RETURNING *')
      .bind('crm-' + crypto.randomUUID(), body, new Date().toISOString(), id, order.amount_agorot).first();
    if (!order) return out(409, {error: 'receipt_in_progress'});
  }

  // A retry sends the exact stored request with the same key: Kabla answers with the first receipt.
  const r = await call(env, 'POST', '/receipts', order.kabla_request, order.kabla_key);
  const doc = r.body?.document;
  if (!(r.status >= 200 && r.status < 300) || !doc?.id || doc.number == null) {
    // Only a clear refusal of a FIRST attempt proves that nothing was issued.
    if (!retry && refused(r.status)) {
      await db.prepare('UPDATE crm_orders SET kabla_key=NULL,kabla_request=NULL,kabla_requested_at=NULL WHERE id=? AND kabla_key=? AND kabla_document_id IS NULL').bind(id, order.kabla_key).run();
      return out(502, {error: reason(r)});
    }
    return out(502, {error: 'receipt_unknown'});
  }
  const number = String(doc.number).slice(0, 40), documentId = String(doc.id).slice(0, 100);
  await db.prepare("UPDATE crm_orders SET paid=1,receipt_number=?,kabla_document_id=?,updated_at=datetime('now') WHERE id=? AND kabla_key=?").bind(number, documentId, id, order.kabla_key).run();
  const sentAmount = JSON.parse(order.kabla_request).payments[0].amount;
  const mismatch = doc.totals?.total != null && Math.abs(Number(doc.totals.total) - sentAmount) > 0.005;
  const sent = email ? await send(env, documentId, email, 'mail-' + order.kabla_key) : null;
  return out(201, {number, sent, mismatch});
}

export async function sendReceipt(env, input) {
  if (!hasKabla(env)) return out(503, {error: 'kabla_missing'});
  if (!input || typeof input.order_id !== 'string' || !uuid.test(input.order_id)) return out(400, {error: 'invalid_order_id'});
  const email = String(input.email ?? '').trim();
  if (!emailOk(email)) return out(400, {error: 'invalid_email'});
  const order = await env.CRM_DB.prepare('SELECT kabla_document_id,receipt_number FROM crm_orders WHERE id=?').bind(input.order_id).first();
  if (!order?.kabla_document_id) return out(404, {error: 'receipt_not_found'});
  return await send(env, order.kabla_document_id, email, 'mail-' + crypto.randomUUID()) ? out(200, {number: order.receipt_number, sent: true}) : out(502, {error: 'mail_failed'});
}
