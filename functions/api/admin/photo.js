import {json, PHOTO_TYPES, MAX_PHOTO} from '../../_content.js';

// PUT : corps = l'image (JPEG, PNG ou WebP, 3 Mo max). DELETE : retire la photo.
export async function onRequestPut({request, env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!PHOTO_TYPES.includes(type)) return json({error: 'bad_type'}, 400);
  const buf = await request.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX_PHOTO) return json({error: 'bad_size'}, 400);
  await env.CONTENT.put('photo', buf, {metadata: {type, updated: new Date().toISOString()}});
  return json({ok: true});
}

export async function onRequestDelete({env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  await env.CONTENT.delete('photo');
  return json({ok: true});
}
