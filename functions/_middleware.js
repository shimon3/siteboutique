import {entryPath, normalizePath, underPrefix, readSession, issueSession, notFound, redirect, SESSION_COOKIE} from './_admin_gate.js';
import {loadContent} from './_content.js';

// Administration invisible.
// Sans cookie de session, /admin et /api/admin répondent exactement comme une page qui n'existe pas.
// La seule entrée est le chemin secret ADMIN_ENTRY_PATH (variable Cloudflare, jamais dans le dépôt).
// Si ADMIN_PASSWORD est défini, ce chemin affiche d'abord un mot de passe ; sinon il ouvre directement la session.
const HIDDEN = ['/admin', '/api/admin'];
const SESSION_TTL = 30 * 24 * 3600;

// Fichiers du dépôt qui ne font pas partie du site.
const PRIVATE = /^\/(tests|scripts|\.github)(\/|$)|\.(md|mjs|py|sql|ya?ml)$/i;

const enc = new TextEncoder();
async function samePassword(a, b) {
  // Comparaison à temps constant via les empreintes SHA-256.
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const u = new Uint8Array(x), w = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ w[i];
  return diff === 0;
}

const loginPage = (error) => new Response(`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>כניסה</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f1ea;color:#1d1c1a;font:17px/1.5 system-ui,sans-serif}
form{display:grid;gap:12px;width:min(320px,90vw)}label{display:grid;gap:6px}input{width:100%}input,button{font:inherit;padding:11px 12px;border:1px solid #1d1c1a;border-radius:4px}
button{background:#1d1c1a;color:#fff;font-weight:700;cursor:pointer}.e{color:#a4262c;margin:0}</style></head>
<body><form method="post"><label>סיסמה<input type="password" name="password" autocomplete="current-password" required autofocus></label>
${error ? '<p class="e">סיסמה שגויה</p>' : ''}<button>כניסה</button></form></body></html>`, {
  status: error ? 401 : 200,
  headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer'}
});

export async function onRequest(context) {
  const {request, env} = context;
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);
  if (path === null || PRIVATE.test(path)) return notFound(request, env);

  // Entrée secrète
  const entry = entryPath(env);
  if (entry && (path === entry || path === entry + '/')) {
    const password = String(env.ADMIN_PASSWORD || '');
    if (password) {
      if (request.method === 'GET' || request.method === 'HEAD') return loginPage(false);
      if (request.method !== 'POST') return notFound(request, env);
      const form = await request.formData().catch(() => null);
      const given = form ? String(form.get('password') || '') : '';
      if (!(await samePassword(given, password))) {
        await new Promise(r => setTimeout(r, 800)); // ralentit les essais
        return loginPage(true);
      }
    }
    const cookie = await issueSession(env, 'admin', SESSION_TTL);
    return cookie ? redirect('/admin/', cookie) : notFound(request, env);
  }

  // Zones cachées
  if (underPrefix(path, HIDDEN)) {
    if (!(await readSession(request, env))) return notFound(request, env);
    if (path.toLowerCase().startsWith('/api/admin') && !['GET', 'HEAD'].includes(request.method)) {
      // Écritures : même origine uniquement + en-tête ajouté par la page d'admin.
      const origin = request.headers.get('origin');
      if (request.headers.get('x-admin') !== '1' || (origin && origin !== url.origin)) {
        return new Response('Forbidden', {status: 403, headers: {'cache-control': 'no-store'}});
      }
    }
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'no-store');
    out.headers.set('x-robots-tag', 'noindex, nofollow');
    return out;
  }

  const isHome = (path === '/' || path === '/index.html') && ['GET', 'HEAD'].includes(request.method);
  let response;
  if (isHome) {
    // Pas de 304 basé sur le fichier statique : les textes peuvent avoir changé dans l'admin.
    const headers = new Headers(request.headers);
    headers.delete('if-none-match');
    headers.delete('if-modified-since');
    response = await context.next(new Request(request, {headers}));
  } else {
    response = await context.next();
  }

  // Page d'accueil : applique les textes modifiés depuis l'admin.
  const type = response.headers.get('content-type') || '';
  if (isHome && type.includes('text/html')) {
    const content = await loadContent(env);
    if (!Object.keys(content.texts).length) return response;
    const rewriter = new HTMLRewriter().on('[data-k]', {
      element(el) {
        const k = el.getAttribute('data-k');
        if (k && Object.prototype.hasOwnProperty.call(content.texts, k)) el.setInnerContent(content.texts[k], {html: false});
      }
    });
    const out = rewriter.transform(response);
    const headers = new Headers(out.headers);
    headers.set('cache-control', 'no-cache');
    headers.delete('etag');
    return new Response(out.body, {status: out.status, headers});
  }
  return response;
}

export {SESSION_COOKIE};
