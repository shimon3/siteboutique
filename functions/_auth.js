// Connexion à l'admin : e-mail + mot de passe, puis code à 6 chiffres (application d'authentification, TOTP).
//
// Étape 1 : e-mail (ADMIN_EMAIL) + mot de passe (ADMIN_PASSWORD).
// Étape 2 : code TOTP. La première fois, un QR code est affiché pour l'enregistrer dans l'application
//           (Google Authenticator, Microsoft Authenticator…) ; le secret est ensuite chiffré dans KV (clé "totp").
// Entre les deux étapes, un cookie signé de 5 minutes garde l'état (sans session admin).
// Trop d'échecs depuis une même adresse IP : blocage 15 minutes.
//
// Téléphone perdu : supprimer la clé "totp" dans le KV (Cloudflare → Workers KV → shmueldigital-content),
// la prochaine connexion proposera un nouveau QR code.

import qrcode from './_lib/qrcode.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const STEP_COOKIE = '__Host-adm-step';
const STEP_TTL = 300;
const MAX_FAILS = 5;
const LOCK_SEC = 900;
// Changer ce préfixe remet les compteurs d'échecs à zéro (les anciens expirent seuls). La limite reste active.
const LOCK_KEY = 'lock2:';

const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// ---------- petits outils crypto ----------
async function sha256(str) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(str)))); }

export async function sameText(a, b) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

async function aesKey(env) {
  const raw = await sha256('totp-key|' + env.ADMIN_COOKIE_SECRET);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await aesKey(env), enc.encode(text));
  return b64u(iv) + '.' + b64u(ct);
}

async function decrypt(env, value) {
  const [iv, ct] = String(value).split('.');
  const pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromB64u(iv)}, await aesKey(env), fromB64u(ct));
  return dec.decode(pt);
}

// ---------- TOTP (RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function base32Bytes(s) {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const v = B32.indexOf(c);
    if (v < 0) throw new Error('base32');
    bits += v.toString(2).padStart(5, '0');
  }
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}

export async function totp(secret, counter) {
  const key = await crypto.subtle.importKey('raw', base32Bytes(secret), {name: 'HMAC', hash: 'SHA-1'}, false, ['sign']);
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}

// Renvoie le compteur accepté (fenêtre ±1, soit ±30 s), ou null.
export async function checkTotp(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const t = Math.floor(now / 30000);
  for (const c of [t, t - 1, t + 1]) if (await sameText(await totp(secret, c), code)) return c;
  return null;
}

// ---------- cookie d'étape signé ----------
async function stepCookie(env, data) {
  const payload = b64u(enc.encode(JSON.stringify({...data, x: Math.floor(Date.now() / 1000) + STEP_TTL})));
  const sig = b64u(await hmac(env.ADMIN_COOKIE_SECRET, 'step|' + payload));
  return `${STEP_COOKIE}=${payload}.${sig}; Path=/; Max-Age=${STEP_TTL}; HttpOnly; Secure; SameSite=Strict`;
}
const clearStep = `${STEP_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

async function readStep(request, env) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + STEP_COOKIE + '=([^;]+)'));
  if (!m) return null;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig) return null;
  if (!(await sameText(b64u(await hmac(env.ADMIN_COOKIE_SECRET, 'step|' + payload)), sig))) return null;
  try {
    const data = JSON.parse(dec.decode(fromB64u(payload)));
    return data.x > Math.floor(Date.now() / 1000) ? data : null;
  } catch { return null; }
}

// ---------- limitation des essais ----------
const ipOf = request => request.headers.get('cf-connecting-ip') || 'local';
// Valeur stockée : {"n": nombre d'échecs, "t": heure du dernier échec en ms}. Le blocage dure 15 min après le dernier échec.
async function failState(env, request) {
  if (!env.CONTENT) return {n: 0, t: 0};
  const raw = await env.CONTENT.get(LOCK_KEY + ipOf(request));
  if (!raw) return {n: 0, t: 0};
  try { const v = JSON.parse(raw); if (typeof v === 'number') return {n: v, t: 0}; return {n: Number(v.n) || 0, t: Number(v.t) || 0}; }
  catch { return {n: Number(raw) || 0, t: 0}; }
}
async function addFail(env, request) {
  if (!env.CONTENT) return;
  const {n} = await failState(env, request);
  await env.CONTENT.put(LOCK_KEY + ipOf(request), JSON.stringify({n: n + 1, t: Date.now()}), {expirationTtl: LOCK_SEC});
}
async function clearFails(env, request) { if (env.CONTENT) await env.CONTENT.delete(LOCK_KEY + ipOf(request)); }

// ---------- pages ----------
function page(title, body, status = 200, cookie) {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  });
  if (cookie) headers.append('set-cookie', cookie);
  return new Response(`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fa;color:#101c38;font:17px/1.5 system-ui,sans-serif}
main{width:min(340px,90vw)}.logo{display:block;width:92px;margin:0 0 18px}h1{font-size:22px;margin:0 0 16px}form{display:grid;gap:12px}label{display:grid;gap:6px}
input,button{font:inherit;padding:11px 12px;border:1px solid #b9c5d8;border-radius:4px;width:100%;box-sizing:border-box}
input.code{letter-spacing:.3em;text-align:center;font-size:22px}button{background:#0b5fe8;border-color:#0b5fe8;color:#fff;font-weight:700;cursor:pointer}
.e{color:#a4262c;margin:0}.h{color:#42536c;font-size:14px;margin:0}.qr{background:#fff;padding:10px;border:1px solid #d5dce7;width:max-content;margin:6px auto}
.qr img{display:block;width:200px;height:200px}code{direction:ltr;display:block;text-align:center;font-size:13px;word-break:break-all;background:#e9eef6;padding:6px;border-radius:4px}</style>
</head><body><main><svg class="logo" viewBox="280 194 636 414" aria-hidden="true"><path fill="#101c38" d="M628 204H425a119 119 0 0 0-5 238h147l3 11-31 43q-13 18-38 18H349l-59 84h200q38 0 60-31l62-83-2-104q-24-24-55-24H430a33.500 33.500 0 0 1 0-67h143z"/><path fill="#0062ff" d="M653 204h67a196.500 196.500 0 0 1 0 393H550l82-111 28-18v50h52a114.500 114.500 0 0 0 0-229H597z"/><circle cx="621" cy="432" r="42.500" fill="#fff" stroke="#101c38" stroke-width="23"/></svg><h1>${esc(title)}</h1>${body}</main></body></html>`, {status, headers});
}

const loginForm = (error, email = '') => page('כניסה לניהול', `<form method="post">
<input type="hidden" name="step" value="password">
<label>מייל<input type="email" name="email" autocomplete="username" required value="${esc(email)}" dir="ltr"></label>
<label>סיסמה<input type="password" name="password" autocomplete="current-password" required></label>
${error ? `<p class="e">${esc(error)}</p>` : ''}<button>המשך</button></form>`, error ? 401 : 200);

const codeForm = (error, cookie) => page('קוד אימות', `<form method="post">
<input type="hidden" name="step" value="code">
<p class="h">הקלד את הקוד בן 6 הספרות מאפליקציית האימות.</p>
<label>קוד<input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus></label>
${error ? `<p class="e">${esc(error)}</p>` : ''}<button>כניסה</button></form>`, error ? 401 : 200, cookie);

function enrollForm(secret, email, error, cookie) {
  const uri = `otpauth://totp/${encodeURIComponent('shmueldigital.com:' + email)}?secret=${secret}&issuer=shmueldigital.com&digits=6&period=30`;
  const q = qrcode(0, 'M');
  q.addData(uri);
  q.make();
  const img = q.createDataURL(5, 2);
  return page('הגדרת אימות דו-שלבי', `<form method="post">
<input type="hidden" name="step" value="enroll">
<p class="h">סרוק את הקוד באפליקציית אימות (Google Authenticator, Microsoft Authenticator…), ואז הקלד את הקוד שמופיע בה.</p>
<div class="qr"><img alt="QR" src="${img}"></div>
<p class="h">אי אפשר לסרוק? הקלד את המפתח ידנית:</p><code>${esc(secret.match(/.{1,4}/g).join(' '))}</code>
<label>קוד<input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
${error ? `<p class="e">${esc(error)}</p>` : ''}<button>אישור והפעלה</button></form>`, error ? 401 : 200, cookie);
}

function locked(t) {
  // t = heure du dernier échec ; 0 = inconnue (ancien format)
  const until = t ? t + LOCK_SEC * 1000 : 0;
  const left = until ? Math.max(1, Math.ceil((until - Date.now()) / 60000)) : 15;
  const at = until ? new Date(until).toLocaleTimeString('he-IL', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem'}) : '';
  const r = page('נחסם זמנית', `<p class="e">יותר מדי ניסיונות.</p><p>אפשר לנסות שוב ${until ? `בעוד <b>${left} דקות</b> (בשעה ${esc(at)})` : 'בעוד 15 דקות לכל היותר'}.</p><p class="h">כל ניסיון שגוי נוסף מאפס את הזמן.</p>`, 429);
  r.headers.set('retry-after', String(until ? Math.ceil((until - Date.now()) / 1000) : LOCK_SEC));
  return r;
}
const slow = () => new Promise(r => setTimeout(r, 700));

async function loadTotp(env) {
  if (!env.CONTENT) return null;
  const v = await env.CONTENT.get('totp', 'json');
  if (!v || !v.secret) return null;
  try { return {secret: await decrypt(env, v.secret), last: Number(v.last) || 0}; } catch { return null; }
}

// Requête venant de notre propre site ? (le navigateur envoie « Origin: null » quand la page est en no-referrer,
// donc on se fie surtout à Sec-Fetch-Site ; une autre origine explicite est refusée.)
export function sameSite(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null' && origin !== new URL(request.url).origin) return false;
  return true;
}

// ---------- point d'entrée ----------
// onSuccess() doit renvoyer la réponse finale (cookie de session + redirection).
export async function handleLogin(request, env, onSuccess) {
  const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(env.ADMIN_PASSWORD || '');
  if (!email || !password || !env.CONTENT) {
    return page('הניהול לא מוגדר', '<p class="e">חסרים ADMIN_EMAIL, ADMIN_PASSWORD או אחסון CONTENT.</p>', 503);
  }
  const fs = await failState(env, request);
  if (fs.n >= MAX_FAILS) return locked(fs.t);

  if (request.method === 'GET' || request.method === 'HEAD') {
    const st = await readStep(request, env);
    if (st && st.s === 'code') return codeForm('');
    if (st && st.s === 'enroll') return enrollForm(st.k, email, '');
    return loginForm('');
  }
  if (request.method !== 'POST') return new Response('Method not allowed', {status: 405});
  if (!sameSite(request)) return new Response('Forbidden', {status: 403});

  const form = await request.formData().catch(() => null);
  if (!form) return loginForm('');
  const step = String(form.get('step') || '');

  if (step === 'password') {
    const givenEmail = String(form.get('email') || '').trim().toLowerCase();
    const givenPass = String(form.get('password') || '');
    const okEmail = await sameText(givenEmail, email);
    const okPass = await sameText(givenPass, password);
    if (!(okEmail && okPass)) {
      await addFail(env, request); await slow();
      return loginForm('מייל או סיסמה שגויים', givenEmail);
    }
    const t = await loadTotp(env);
    if (t) return codeForm('', await stepCookie(env, {s: 'code'}));
    const secret = newSecret();
    return enrollForm(secret, email, '', await stepCookie(env, {s: 'enroll', k: secret}));
  }

  const st = await readStep(request, env);
  if (!st) return loginForm('הזמן עבר, צריך להתחיל מחדש.');
  const code = String(form.get('code') || '').replace(/\s/g, '');

  if (step === 'code' && st.s === 'code') {
    const t = await loadTotp(env);
    if (!t) return loginForm('');
    const c = await checkTotp(t.secret, code);
    if (c === null || c <= t.last) { await addFail(env, request); await slow(); return codeForm('קוד שגוי'); }
    const stored = await env.CONTENT.get('totp', 'json');
    await env.CONTENT.put('totp', JSON.stringify({...stored, last: c}));
    await clearFails(env, request);
    return withCookie(await onSuccess(), clearStep);
  }

  if (step === 'enroll' && st.s === 'enroll' && st.k) {
    if (await loadTotp(env)) return loginForm('');
    const c = await checkTotp(st.k, code);
    if (c === null) { await addFail(env, request); await slow(); return enrollForm(st.k, email, 'קוד שגוי, נסה שוב'); }
    await env.CONTENT.put('totp', JSON.stringify({secret: await encrypt(env, st.k), last: c, created: new Date().toISOString()}));
    await clearFails(env, request);
    return withCookie(await onSuccess(), clearStep);
  }
  return loginForm('');
}

function withCookie(response, cookie) {
  const r = new Response(response.body, response);
  r.headers.append('set-cookie', cookie);
  return r;
}
