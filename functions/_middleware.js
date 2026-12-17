import {entryPath, normalizePath, underPrefix, readSession, issueSession, notFound, redirect, SESSION_COOKIE} from './_admin_gate.js';
import {loadContent} from './_content.js';
import {handleLogin} from './_auth.js';

// Administration invisible.
// Sans cookie de session, /admin et /api/admin répondent exactement comme une page qui n'existe pas.
// La seule entrée est le chemin secret ADMIN_ENTRY_PATH (variable Cloudflare, jamais dans le dépôt).
// Ce chemin demande l'e-mail, le mot de passe puis le code de l'application d'authentification (MFA).
const HIDDEN = ['/admin', '/api/admin'];
const SESSION_TTL = 7 * 24 * 3600; // une connexion complète (mot de passe + code) tous les 7 jours

// Fichiers du dépôt qui ne font pas partie du site.
const PRIVATE = /^\/(tests|scripts|\.github)(\/|$)|\.(md|mjs|py|sql|ya?ml)$/i;

export async function onRequest(context) {
  const {request, env} = context;
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);
  if (path === null || PRIVATE.test(path)) return notFound(request, env);

  // Entrée secrète : e-mail + mot de passe + code d'authentification (voir _auth.js)
  const entry = entryPath(env);
  if (entry && (path === entry || path === entry + '/')) {
    return handleLogin(request, env, async () => {
      const cookie = await issueSession(env, 'admin-mfa', SESSION_TTL);
      return cookie ? redirect('/admin/', cookie) : notFound(request, env);
    });
  }

  // Zones cachées
  if (underPrefix(path, HIDDEN)) {
    const session = await readSession(request, env);
    // Seules les sessions ouvertes avec le code MFA sont acceptées.
    if (!session || session.who !== 'admin-mfa') return notFound(request, env);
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
