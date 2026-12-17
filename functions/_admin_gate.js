// Invisible admin area.
// Without a valid admin session, admin URLs answer exactly like a URL that does not exist
// (same status, same body, same headers): nothing tells a visitor that an admin area is there.
// The only way in is a secret entry path kept in the ADMIN_ENTRY_PATH variable (Cloudflare dashboard only,
// never in the repository). Visiting it issues a signed session cookie (HMAC with ADMIN_COOKIE_SECRET).
// Both variables missing or too short = admin closed for everyone (fail-closed).

const enc = new TextEncoder();
const dec = new TextDecoder();
export const SESSION_COOKIE = "__Host-adm";

const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));
const secretOk = s => typeof s === "string" && s.length >= 32;
const hmacKey = secret => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

// "/<slug>" when ADMIN_ENTRY_PATH is a long random slug, otherwise null (entry disabled).
export function entryPath(env) {
  const s = String(env.ADMIN_ENTRY_PATH || "").trim().replace(/^\/+|\/+$/g, "");
  return /^[A-Za-z0-9_-]{24,128}$/.test(s) ? "/" + s : null;
}

export function normalizePath(pathname) {
  try { return decodeURIComponent(pathname).replace(/\/{2,}/g, "/"); } catch { return null; }
}

export function underPrefix(path, prefixes) {
  const p = path.toLowerCase();
  return prefixes.some(prefix => p === prefix || p.startsWith(prefix + "/"));
}

export function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

// Set-Cookie value for a new session, or null if the secret is not configured.
export async function issueSession(env, who, ttlSec) {
  if (!secretOk(env.ADMIN_COOKIE_SECRET)) return null;
  const payload = b64u(enc.encode(JSON.stringify({ w: String(who || "admin").slice(0, 200), x: Math.floor(Date.now() / 1000) + ttlSec })));
  const sig = b64u(await crypto.subtle.sign("HMAC", await hmacKey(env.ADMIN_COOKIE_SECRET), enc.encode(payload)));
  // Lax (not Strict): the entry may be reached through a cross-site login redirect chain.
  return `${SESSION_COOKIE}=${payload}.${sig}; Path=/; Max-Age=${ttlSec}; HttpOnly; Secure; SameSite=Lax`;
}

// { who } for a valid, unexpired session cookie, otherwise null.
export async function readSession(request, env) {
  if (!secretOk(env.ADMIN_COOKIE_SECRET)) return null;
  const value = readCookie(request, SESSION_COOKIE);
  if (!value || value.length > 1024) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(env.ADMIN_COOKIE_SECRET), fromB64u(parts[1]), enc.encode(parts[0]));
    if (!ok) return null;
    const data = JSON.parse(dec.decode(fromB64u(parts[0])));
    if (typeof data.x !== "number" || data.x <= Math.floor(Date.now() / 1000)) return null;
    return { who: String(data.w || "admin").slice(0, 200) };
  } catch { return null; }
}

// Exactly what the site answers for a URL that does not exist: ask the static assets for a random missing path.
export async function notFound(request, env) {
  if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
    const url = new URL(request.url);
    url.pathname = "/" + crypto.randomUUID();
    url.search = "";
    const headers = new Headers(request.headers);
    headers.delete("cookie");
    return env.ASSETS.fetch(new Request(url, { method: request.method, headers }));
  }
  return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

export function redirect(location, setCookie) {
  const headers = new Headers({ location, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" });
  if (setCookie) headers.append("set-cookie", setCookie);
  return new Response(null, { status: 302, headers });
}
