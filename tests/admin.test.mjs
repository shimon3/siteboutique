// Run: node --test tests/admin.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/_middleware.js';
import {onRequestPut as putContent, onRequestGet as getContent} from '../functions/api/admin/content.js';
import {totp, checkTotp, newSecret} from '../functions/_auth.js';

const ORIGIN = 'https://shmueldigital.com';
const ENTRY = 'Zr4pK8wQ2mN6vX9tB3cL7hJyQ1';
const ASSETS = {fetch: async () => new Response('<!doctype html>site', {status: 200})};
const kv = () => {
  const m = new Map();
  return {m, get: async (k, t) => m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null,
    put: async (k, v) => m.set(k, v), delete: async k => m.delete(k)};
};
const mkEnv = () => ({ASSETS, CONTENT: kv(), ADMIN_ENTRY_PATH: ENTRY, ADMIN_COOKIE_SECRET: 'x'.repeat(48),
  ADMIN_EMAIL: 'info@shmueldigital.com', ADMIN_PASSWORD: 'un-bon-mot-de-passe'});
const run = (env, path, init = {}) => onRequest({request: new Request(ORIGIN + path, init), env, next: async () => new Response('PANEL', {headers: {'content-type': 'text/plain'}})});
const post = (env, fields, cookie) => run(env, '/' + ENTRY, {method: 'POST', body: new URLSearchParams(fields), headers: cookie ? {cookie} : {}});
const missing = async r => r.status === 200 && (await r.text()) === '<!doctype html>site';
const cookieOf = r => (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).map(c => c.split(';')[0]);

test('TOTP RFC 6238 (vecteur SHA-1)', async () => {
  // Secret "12345678901234567890" en base32, T=59s → 94287082 (8 chiffres) → 287082
  assert.equal(await totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082');
  const s = newSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.equal(await checkTotp(s, await totp(s, Math.floor(Date.now() / 30000))), Math.floor(Date.now() / 30000));
  assert.equal(await checkTotp(s, '12345'), null);
});

test('admin invisible sans session', async () => {
  const env = mkEnv();
  for (const p of ['/admin', '/admin/', '/Admin/', '/%61dmin/', '//admin/', '/api/admin/content', '/tests/admin.test.mjs', '/README.md'])
    assert.ok(await missing(await run(env, p)), p);
});

test('parcours complet : mot de passe → QR → code → session', async () => {
  const env = mkEnv();
  assert.equal((await run(env, '/' + ENTRY)).status, 200);
  assert.equal((await post(env, {step: 'password', email: 'info@shmueldigital.com', password: 'faux'})).status, 401);
  const r1 = await post(env, {step: 'password', email: 'INFO@shmueldigital.com', password: 'un-bon-mot-de-passe'});
  const html = await r1.text();
  assert.match(html, /otpauth|data:image\/gif/);
  const step = cookieOf(r1)[0];
  const secret = (html.match(/<code>([A-Z2-7 ]+)<\/code>/) || [])[1].replace(/ /g, '');
  assert.equal((await post(env, {step: 'enroll', code: '000000'}, step)).status, 401);
  const r2 = await post(env, {step: 'enroll', code: await totp(secret, Math.floor(Date.now() / 30000))}, step);
  assert.equal(r2.status, 302);
  const session = cookieOf(r2).find(c => c.startsWith('__Host-adm='));
  assert.ok(session);
  assert.ok(env.CONTENT.m.has('totp'));
  assert.ok(!env.CONTENT.m.get('totp').includes(secret), 'secret chiffré');
  assert.equal(await (await run(env, '/admin/', {headers: {cookie: session}})).text(), 'PANEL');
  // écritures protégées
  assert.equal((await run(env, '/api/admin/content', {method: 'PUT', headers: {cookie: session}})).status, 403);
  assert.equal((await run(env, '/api/admin/content', {method: 'PUT', headers: {cookie: session, 'x-admin': '1', origin: 'https://evil.example'}})).status, 403);
  // connexion suivante : demande le code, pas de nouveau QR ; un code déjà utilisé est refusé
  const r3 = await post(env, {step: 'password', email: 'info@shmueldigital.com', password: 'un-bon-mot-de-passe'});
  assert.doesNotMatch(await r3.text(), /data:image/);
  const s3 = cookieOf(r3)[0];
  const used = await totp(secret, Math.floor(Date.now() / 30000));
  assert.equal((await post(env, {step: 'code', code: used}, s3)).status, 401);
  const next = await totp(secret, Math.floor(Date.now() / 30000) + 1);
  assert.equal((await post(env, {step: 'code', code: next}, s3)).status, 302);
});

test('formulaire envoyé avec Origin: null (page no-referrer) accepté, autre site refusé', async () => {
  const env = mkEnv();
  const ok = await run(env, '/' + ENTRY, {method: 'POST', body: new URLSearchParams({step: 'password', email: 'info@shmueldigital.com', password: 'un-bon-mot-de-passe'}), headers: {origin: 'null', 'sec-fetch-site': 'same-origin'}});
  assert.equal(ok.status, 200);
  const bad = await run(env, '/' + ENTRY, {method: 'POST', body: new URLSearchParams({step: 'password'}), headers: {'sec-fetch-site': 'cross-site'}});
  assert.equal(bad.status, 403);
});

test('le code ne marche pas sans passer par le mot de passe', async () => {
  const env = mkEnv();
  const r = await post(env, {step: 'code', code: '123456'});
  assert.notEqual(r.status, 302);
  assert.equal(r.headers.get('set-cookie'), null);
});

test('blocage après 5 échecs', async () => {
  const env = mkEnv();
  for (let i = 0; i < 5; i++) await post(env, {step: 'password', email: 'a@b.c', password: 'x'});
  assert.equal((await run(env, '/' + ENTRY)).status, 429);
});

test('fermé si la config manque', async () => {
  const r = await run({ASSETS}, '/' + ENTRY);
  assert.notEqual(r.status, 302);
  const e = mkEnv(); delete e.ADMIN_EMAIL;
  assert.equal((await run(e, '/' + ENTRY)).status, 503);
});

test('API contenu', async () => {
  const CONTENT = kv();
  const put = body => putContent({request: new Request(ORIGIN + '/api/admin/content', {method: 'PUT', body: JSON.stringify(body)}), env: {CONTENT}});
  assert.equal((await put({texts: {'intro.01': 'שלום'}})).status, 200);
  assert.deepEqual((await (await getContent({env: {CONTENT}})).json()).texts, {'intro.01': 'שלום'});
  assert.equal((await put({texts: {'bad key': 'x'}})).status, 400);
  assert.equal((await put({texts: {'intro.02': ''}})).status, 400);
  assert.equal((await put({texts: {'intro.01': null}})).status, 200);
  assert.equal((await getContent({env: {}})).status, 503);
});
