import {loadContent, json, KEY_RE, MAX_TEXT} from '../../_content.js';

// GET : textes modifiés. PUT : { texts: { clé: texte | null } } (null = revenir au texte d'origine).
export async function onRequestGet({env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  return json(await loadContent(env));
}

export async function onRequestPut({request, env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.texts !== 'object' || body.texts === null) return json({error: 'bad_request'}, 400);
  const current = await loadContent(env);
  const texts = {...current.texts};
  for (const [k, v] of Object.entries(body.texts)) {
    if (!KEY_RE.test(k)) return json({error: 'bad_key', key: k}, 400);
    if (v === null) { delete texts[k]; continue; }
    if (typeof v !== 'string' || !v.trim() || v.length > MAX_TEXT) return json({error: 'bad_text', key: k}, 400);
    texts[k] = v.replace(/\r\n/g, '\n').trim();
  }
  const data = {texts, updated: new Date().toISOString()};
  await env.CONTENT.put('content', JSON.stringify(data));
  return json(data);
}
