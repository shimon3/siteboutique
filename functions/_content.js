// Contenu modifiable depuis l'admin, stocké dans Cloudflare KV (liaison CONTENT).
// Clé "content" : { texts: { "intro.01": "...", ... }, updated: "ISO date" }
// Clé "photo"   : image (avec metadata { type })
export const MAX_TEXT = 2000;
export const KEY_RE = /^[a-z]+\.\d{2}$/;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTO = 3 * 1024 * 1024;

export async function loadContent(env) {
  const empty = {texts: {}, updated: null};
  if (!env.CONTENT) return empty;
  try {
    const data = await env.CONTENT.get('content', 'json');
    if (!data || typeof data.texts !== 'object' || data.texts === null) return empty;
    return {texts: data.texts, updated: data.updated || null};
  } catch { return empty; }
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}
});
