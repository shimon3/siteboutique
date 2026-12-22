// Public endpoint: stores a contact-form request in the private CRM as a new lead.
// It only ever inserts. It never reads back, updates or reveals CRM data.
import {validateClient} from '../_crm_validation.mjs';
import {notifyLead} from '../_telegram.mjs';

const MAX_PER_IP = 5;      // per hour
const MAX_PER_DAY = 40;    // all visitors together: the form cannot flood the CRM
const MARK = 'פנייה מהאתר';
const LANGS = {he: 'עברית', fr: 'צרפתית'};
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex'}});

export async function onRequest({request, env, waitUntil}) {
  if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({error: 'forbidden'}, 403);
  if (!env.CRM_DB || !env.CONTENT) return json({error: 'unavailable'}, 503);
  try {
    const raw = await request.text();
    if (raw.length > 8000) return json({error: 'payload_too_large'}, 413);
    let input;
    try { input = JSON.parse(raw); } catch { return json({error: 'invalid_json'}, 400); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return json({error: 'invalid_body'}, 400);
    if (input.botcheck) return json({ok: true}); // hidden box ticked: a robot, silently ignored
    const {name, phone, email, message} = input;
    if (typeof message !== 'string' || !message.trim() || message.length > 3000) return json({error: 'invalid_message'}, 400);
    if (typeof phone !== 'string' || phone.replace(/\D/g, '').length < 7) return json({error: 'invalid_phone'}, 400);
    const lang = Object.hasOwn(LANGS, input.lang) ? LANGS[input.lang] : LANGS.he;
    const day = new Date().toLocaleDateString('he-IL', {timeZone: 'Asia/Jerusalem'});
    const checked = validateClient({display_name: name, phone, email, notes: `${MARK} (${lang}), ${day}\n${message.trim()}`, status: 'lead'});
    if (!checked.ok) return json({error: checked.error}, 400);

    const key = 'lead:' + (request.headers.get('cf-connecting-ip') || 'local');
    const count = Number(await env.CONTENT.get(key)) || 0;
    if (count >= MAX_PER_IP) return json({error: 'too_many_requests'}, 429);
    await env.CONTENT.put(key, String(count + 1), {expirationTtl: 3600});

    const v = checked.value;
    const saved = await env.CRM_DB.prepare(
      "INSERT INTO crm_clients(id,display_name,email,phone,notes,status) SELECT ?,?,?,?,?,'lead' WHERE (SELECT COUNT(*) FROM crm_clients WHERE notes LIKE ? AND created_at>datetime('now','-1 day'))<? RETURNING id"
    ).bind(crypto.randomUUID(), v.display_name, v.email, v.phone, v.notes, MARK + '%', MAX_PER_DAY).first();
    if (!saved) return json({error: 'too_many_requests'}, 429);
    // The alert runs after the reply: Telegram being slow or down never affects the visitor.
    const alert = notifyLead(env, {...v, message: message.trim()}, new URL(request.url).origin).catch(() => false);
    if (waitUntil) waitUntil(alert); else await alert;
    return json({ok: true}, 201);
  } catch {
    return json({error: 'internal_error'}, 500);
  }
}
