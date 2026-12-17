// Run: node --test tests/admin.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/_middleware.js';
import {onRequestPut as putContent, onRequestGet as getContent} from '../functions/api/admin/content.js';

const ORIGIN = 'https://shmueldigital.com';
const ENTRY = 'Zr4pK8wQ2mN6vX9tB3cL7hJyQ1';
const ASSETS = {fetch: async req => new Response('<!doctype html>site', {status: 200, headers: {'x-seen-path': new URL(req.url).pathname}})};
const base = {ASSETS, ADMIN_ENTRY_PATH: ENTRY, ADMIN_COOKIE_SECRET: 'x'.repeat(48)};
const run = (path, init = {}, env = base) => onRequest({request: new Request(ORIGIN + path, init), env, next: async () => new Response('PANEL', {headers: {'content-type': 'text/plain'}})});
const missing = async r => r.status === 200 && (await r.text()) === '<!doctype html>site';

test('admin invisible sans cookie', async () => {
  for (const p of ['/admin', '/admin/', '/admin/index.html', '/Admin/', '/%61dmin/', '//admin/', '/api/admin/content', '/tests/admin.test.mjs', '/README.md'])
    assert.ok(await missing(await run(p)), p);
});

test('le reste du site passe', async () => {
  for (const p of ['/css/style.css', '/media/photo', '/administration']) assert.equal(await (await run(p)).text(), 'PANEL', p);
});

test('entrée secrète sans mot de passe → cookie → admin ouvert', async () => {
  const r = await run('/' + ENTRY);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/admin/');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal(await (await run('/admin/', {headers: {cookie}})).text(), 'PANEL');
  // écriture sans en-tête x-admin refusée
  assert.equal((await run('/api/admin/content', {method: 'PUT', headers: {cookie}})).status, 403);
  // écriture depuis une autre origine refusée
  assert.equal((await run('/api/admin/content', {method: 'PUT', headers: {cookie, 'x-admin': '1', origin: 'https://evil.example'}})).status, 403);
  assert.equal(await (await run('/api/admin/content', {method: 'PUT', headers: {cookie, 'x-admin': '1', origin: ORIGIN}})).text(), 'PANEL');
});

test('mot de passe exigé si ADMIN_PASSWORD', async () => {
  const env = {...base, ADMIN_PASSWORD: 'un-bon-mot-de-passe'};
  const g = await run('/' + ENTRY, {}, env);
  assert.equal(g.status, 200); assert.equal(g.headers.get('set-cookie'), null);
  const bad = await run('/' + ENTRY, {method: 'POST', body: new URLSearchParams({password: 'faux'})}, env);
  assert.equal(bad.status, 401); assert.equal(bad.headers.get('set-cookie'), null);
  const ok = await run('/' + ENTRY, {method: 'POST', body: new URLSearchParams({password: 'un-bon-mot-de-passe'})}, env);
  assert.equal(ok.status, 302); assert.match(ok.headers.get('set-cookie'), /^__Host-adm=/);
});

test('fermé si les variables manquent', async () => {
  const r = await run('/' + ENTRY, {}, {ASSETS});
  assert.notEqual(r.status, 302); assert.equal(r.headers.get('set-cookie'), null);
  assert.ok(await missing(await run('/' + ENTRY, {}, {...base, ADMIN_COOKIE_SECRET: 'court'})));
});

test('API contenu', async () => {
  const store = new Map();
  const CONTENT = {get: async (k, t) => store.has(k) ? JSON.parse(store.get(k)) : null, put: async (k, v) => store.set(k, v)};
  const put = body => putContent({request: new Request(ORIGIN + '/api/admin/content', {method: 'PUT', body: JSON.stringify(body)}), env: {CONTENT}});
  assert.equal((await put({texts: {'intro.01': 'שלום'}})).status, 200);
  assert.deepEqual((await (await getContent({env: {CONTENT}})).json()).texts, {'intro.01': 'שלום'});
  assert.equal((await put({texts: {'bad key': 'x'}})).status, 400);
  assert.equal((await put({texts: {'intro.02': ''}})).status, 400);
  assert.equal((await put({texts: {'intro.01': null}})).status, 200);
  assert.deepEqual((await (await getContent({env: {CONTENT}})).json()).texts, {});
  assert.equal((await getContent({env: {}})).status, 503);
});
