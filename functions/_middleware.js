import {entryPath, normalizePath, underPrefix, readSession, issueSession, notFound, redirect, SESSION_COOKIE} from './_admin_gate.js';
import {loadContent} from './_content.js';
import {handleLogin, sameSite} from './_auth.js';

// Administration invisible.
// Sans cookie de session, /admin et /api/admin répondent exactement comme une page qui n'existe pas.
// La seule entrée est le chemin secret ADMIN_ENTRY_PATH (variable Cloudflare, jamais dans le dépôt).
// Ce chemin demande l'e-mail, le mot de passe puis le code de l'application d'authentification (MFA).
const HIDDEN = ['/admin', '/api/admin'];
// CRM routes require an existing MFA admin session and an isolated CRM_DB binding.
// Never allow Pages to serve /gestion or /api/crm to unauthenticated visitors.
const CRM_RESERVED = ['/gestion', '/api/crm'];
const SESSION_TTL = 7 * 24 * 3600; // une connexion complète (mot de passe + code) tous les 7 jours

// Fichiers du dépôt qui ne font pas partie du site.
const PRIVATE = /^\/(tests|scripts|\.github)(\/|$)|\.(md|mjs|py|sql|ya?ml)$/i;

async function originalOnRequest(context) {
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

  // CRM is owner-only in MVP; absence of a dedicated D1 binding keeps it closed.
  if (underPrefix(path, CRM_RESERVED)) {
    if (!env.CRM_DB) return notFound(request, env);
    const session = await readSession(request, env);
    if (!session || session.who !== 'admin-mfa') return notFound(request, env);
    const isApi = underPrefix(path, ['/api/crm']);
    if (isApi && !['GET', 'HEAD'].includes(request.method)) {
      if (request.headers.get('x-crm') !== '1' || request.headers.get('origin') !== url.origin || !sameSite(request)) {
        return new Response('Forbidden', {status: 403, headers: {'cache-control': 'no-store'}});
      }
    }
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'no-store');
    out.headers.set('x-robots-tag', 'noindex, nofollow');
    out.headers.set('x-content-type-options', 'nosniff');
    return out;
  }

  // Zones cachées
  if (underPrefix(path, HIDDEN)) {
    const session = await readSession(request, env);
    // Seules les sessions ouvertes avec le code MFA sont acceptées.
    if (!session || session.who !== 'admin-mfa') return notFound(request, env);
    if (path.toLowerCase().startsWith('/api/admin') && !['GET', 'HEAD'].includes(request.method)) {
      // Écritures : même origine uniquement + en-tête ajouté par la page d'admin.
      if (request.headers.get('x-admin') !== '1' || !sameSite(request)) {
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


const SUIVI_HOST = "shmueldigital.com";
const SUIVI_ID = "shmuel-digital";
const SUIVI_PATH = new RegExp("^/(index\\.html|(?:fr|about|services|contact|privacy|terms)(?:/|\\.html)?)?$",'i');
const SUIVI_COOKIE = 'suivi_owner';
const SUIVI_BOTS = /bot|crawl|spider|slurp|preview|monitor|uptime|curl|wget|python|httpclient|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|discord|embedly|semrush|ahrefs|suiviprojet/i;
function suiviCookieValue(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const t = part.trim();
    if (t.startsWith(name+'=')) return t.slice(name.length+1);
  }
  return '';
}
// Appareil enregistré : 'samuel', 'haim', 'eviatar', ou '1' (ancien réglage, sans nom).
function suiviOwner(request) {
  const v = suiviCookieValue(request, SUIVI_COOKIE);
  return ['1','samuel','haim','eviatar'].includes(v) ? v : '';
}
async function suiviWho(request, env) {
  const v = suiviOwner(request);
  if (v && v !== '1') return {owner: true, name: v};
  // Session de l'admin : c'est Samuel, même sans avoir enregistré l'appareil.
  try { if ((await readSession(request, env))?.who === 'admin-mfa') return {owner: true, name: 'samuel'}; } catch {}
  return {owner: Boolean(v), name: null};
}
// Une connexion = une visite après au moins 30 minutes sans visite. Le délai est gardé dans le navigateur.
// Samuel : jour et heure. Haim et Eviatar : seulement un nombre par jour, aucune heure enregistrée.
async function suiviConnection(env, name) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const day = parts.year+'-'+parts.month+'-'+parts.day, at = name === 'samuel' ? parts.hour+':'+parts.minute : '';
  await env.SUIVI_TRAFFIC.prepare('INSERT INTO suivi_connexions(who,site,day,at,n) VALUES(?,?,?,?,1) ON CONFLICT(who,site,day,at) DO UPDATE SET n=n+1').bind(name,SUIVI_ID,day,at).run();
}
function suiviPage(owner, cookie, status = 200) {
  const h = {'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
  if(cookie) h['Set-Cookie']=cookie;
  return new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mes statistiques</title><style>body{font:16px system-ui;background:#f4f5f7;color:#20252e;max-width:520px;margin:10vh auto;padding:24px}main{background:white;padding:28px;border-radius:16px}button{font:inherit;padding:12px 16px;background:#265de2;color:white;border:0;border-radius:8px}a{color:#265de2}</style><main><h1>Mes statistiques</h1><p>'+ (owner?'Cet appareil est identifié comme personnel.':'Cet appareil est compté comme visiteur externe.')+'</p><p>Ce réglage concerne ce navigateur uniquement et ne donne aucun accès administrateur.</p><form method="post"><button type="submit" name="mode" value="'+(owner?'off':'on')+'">'+(owner?'Compter comme visiteur externe':'Identifier cet appareil comme personnel')+'</button></form><p><a href="/">Retour au site</a></p></main></html>', {status, headers:h});
}
// Bouton « Enregistrer cet appareil » de SuiviProjet : un seul lien règle les trois sites, l'un après l'autre.
// ?activer=1&qui=samuel|haim|eviatar : compter ce navigateur à part des clients ; ?activer=0 : le compter à nouveau comme client.
const SUIVI_CHAIN = ['mercazmoshiach.com', 'yombeyomo.com', 'shmueldigital.com'];
function suiviCookie(owner, name = '1') {
  return SUIVI_COOKIE+'='+(owner?name:'')+'; Max-Age='+(owner?31536000:0)+'; Domain='+SUIVI_HOST+'; Path=/; Secure; HttpOnly; SameSite=Lax';
}
const suiviNom = q => ['haim','eviatar'].includes(q) ? q : 'samuel';
function suiviChain(url) {
  const owner=url.searchParams.get('activer')==='1', name=suiviNom(url.searchParams.get('qui')), i=SUIVI_CHAIN.indexOf(SUIVI_HOST);
  const done=url.searchParams.get('fait')===String(i)?i+1:1, next=SUIVI_CHAIN[i+1];
  if(next) return new Response(null,{status:302,headers:{Location:'https://'+next+'/suivi-proprietaire?activer='+(owner?1:0)+(owner?'&qui='+name:'')+'&fait='+done,'Set-Cookie':suiviCookie(owner,name),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  const all=done===SUIVI_CHAIN.length;
  const fr=!all?'Seul ce site a été réglé. Recommence depuis le bouton de SuiviProjet.':owner?'C’est fait. Les visites de cet appareil sont comptées à part des clients. '+(name!=='samuel'?'On garde seulement le nombre de connexions par jour.':'Le jour et l’heure de chaque connexion sont gardés.'):'C’est fait. Cet appareil est à nouveau compté comme un client.';
  const he=!all?'רק האתר הזה עודכן. נסו שוב מהקישור המקורי.':owner?'בוצע. הביקורים מהמכשיר הזה נספרים בנפרד מהלקוחות. '+(name!=='samuel'?'נשמר רק מספר הכניסות בכל יום.':'נשמרים היום והשעה של כל כניסה.'):'בוצע. המכשיר הזה נספר שוב כלקוח.';
  return new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mes statistiques</title><style>body{font:18px/1.5 system-ui;background:#f4f5f7;color:#20252e;max-width:520px;margin:10vh auto;padding:24px}main{background:white;padding:28px;border-radius:12px}small{color:#5b6270}</style><main><p><strong>'+fr+'</strong></p><p lang="he" dir="rtl"><strong>'+he+'</strong></p>'+(all?'<p><small>Mercaz Moshiach · Yom Beyomo · ShmuelDigital</small></p>':'')+'</main></html>',{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",'Set-Cookie':suiviCookie(owner,name)}});
}
async function suiviRoute(request, env, url) {
  if (!env.SUIVI_TRAFFIC || !env.ADMIN_COOKIE_SECRET) return new Response('Statistiques indisponibles', {status:503,headers:{'Cache-Control':'no-store'}});
  const dest=request.headers.get('sec-fetch-dest');
  if (request.method === 'GET' && dest === 'document' && ['0','1'].includes(url.searchParams.get('activer'))) return suiviChain(url);
  if (request.method === 'GET') return suiviPage(suiviOwner(request));
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return new Response('Forbidden',{status:403});
  let mode; try {mode=(await request.formData()).get('mode');}catch{return new Response('Bad request',{status:400});}
  if (mode!=='on' && mode!=='off') return new Response('Bad request',{status:400});
  const owner=mode==='on';
  return suiviPage(owner,suiviCookie(owner));
}
async function suiviKey(env) {
  return crypto.subtle.importKey('raw',new TextEncoder().encode(env.ADMIN_COOKIE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
}
async function suiviVisitor(key, day, ip, ua) {
  const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('suivi-v1|'+SUIVI_ID+'|'+day+'|'+ip+'|'+ua));
  return Array.from(new Uint8Array(sig).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
// Anciennes visites : retrouve celles de cet appareil (même connexion internet, même navigateur) sur 30 jours.
// Rien n'est modifié dans traffic_daily : on note seulement à côté quelles lignes ne sont pas des clients.
async function suiviPast(request, env, name) {
  const ip=request.headers.get('cf-connecting-ip'), ua=request.headers.get('User-Agent');
  if(!ip || !ua || !env.ADMIN_COOKIE_SECRET || !env.SUIVI_TRAFFIC)return;
  const key=await suiviKey(env), days=Array.from({length:30},(_,i)=>new Date(Date.now()-i*86400000).toISOString().slice(0,10));
  const sql=env.SUIVI_TRAFFIC.prepare("INSERT OR IGNORE INTO suivi_appareils(site,day,visitor,who) SELECT site,day,visitor,? FROM traffic_daily WHERE site=? AND day=? AND kind='external' AND visitor=?");
  await env.SUIVI_TRAFFIC.batch(await Promise.all(days.map(async day=>sql.bind(name,SUIVI_ID,day,await suiviVisitor(key,day,ip,ua)))));
}
async function suiviRecord(request, env, owner) {
  const ip=request.headers.get('cf-connecting-ip');
  if(!ip || !env.ADMIN_COOKIE_SECRET || !env.SUIVI_TRAFFIC)return;
  const day=new Date().toISOString().slice(0,10);
  const visitor=await suiviVisitor(await suiviKey(env),day,ip,request.headers.get('User-Agent'));
  const kind=owner?'owner':'external';
  await env.SUIVI_TRAFFIC.prepare('INSERT INTO traffic_daily(site,day,kind,visitor,views) VALUES(?,?,?,?,1) ON CONFLICT(site,day,kind,visitor) DO UPDATE SET views=views+1').bind(SUIVI_ID,day,kind,visitor).run();
}
export async function onRequest(context) {
  const {request,env}=context;
  const url=new URL(request.url);
  // Old public address: one site, one address. Preview addresses (xxx.pashut-mahshuv.pages.dev) are not affected.
  if (url.hostname==='pashut-mahshuv.pages.dev' && ['GET','HEAD'].includes(request.method)) {
    return Response.redirect('https://'+SUIVI_HOST+url.pathname+url.search, 301);
  }
  const publicHost=url.hostname===SUIVI_HOST || url.hostname==='www.'+SUIVI_HOST;
  if (publicHost && url.pathname==='/suivi-proprietaire') {
    if (request.method==='GET' && request.headers.get('sec-fetch-dest')==='document' && url.searchParams.get('activer')==='1')
      context.waitUntil(suiviPast(request,env,suiviNom(url.searchParams.get('qui'))).catch(()=>{}));
    return suiviRoute(request,env,url);
  }
  const response=await originalOnRequest(context);
  try {
    const ua=request.headers.get('User-Agent')||'';
    const page=publicHost && request.method==='GET' &&
      (request.headers.get('Accept')||'').includes('text/html') && ua.length>20 && !SUIVI_BOTS.test(ua) &&
      !request.headers.get('sec-purpose') && !request.headers.get('purpose') &&
      (!request.headers.get('sec-fetch-dest') || request.headers.get('sec-fetch-dest')==='document' ||
        // The installed admin app loads its pages through a service worker, which sends "empty".
        underPrefix(url.pathname, [...HIDDEN, ...CRM_RESERVED]));
    const full=response.status===200 && (response.headers.get('Content-Type')||'').includes('text/html');
    if (page && (full || response.status===304)) {
      const who=await suiviWho(request,env);
      if (full && SUIVI_PATH.test(url.pathname)) context.waitUntil(suiviRecord(request,env,who.owner).catch(()=>{}));
      if (who.name && env.SUIVI_TRAFFIC) {
        if (!suiviCookieValue(request,'suivi_vu')) {
          context.waitUntil(suiviConnection(env,who.name).catch(()=>{}));
          context.waitUntil(suiviPast(request,env,who.name).catch(()=>{}));
        }
        const out=new Response(response.body,response);
        // Reconnu par son compte : ce navigateur le reste, même après la fin de la session.
        if (suiviOwner(request)!==who.name) out.headers.append('Set-Cookie',suiviCookie(true,who.name));
        out.headers.append('Set-Cookie','suivi_vu=1; Max-Age=1800; Domain='+SUIVI_HOST+'; Path=/; Secure; HttpOnly; SameSite=Lax');
        return out;
      }
    }
  } catch {}
  return response;
}
