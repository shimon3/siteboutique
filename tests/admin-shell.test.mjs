import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pages=[read('admin/index.html'),read('gestion/index.html')];
test('both admin pages share the same stylesheet, menu and logout',()=>{
 for(const html of pages){
  assert.ok(html.includes('href="/admin/shell.css"'));
  assert.ok(html.includes('id="logout"'));
  const nav=html.match(/<nav aria-label="ניווט">(.*?)<\/nav>/s)[1];
  assert.deepEqual([...nav.matchAll(/>([^<]+)</g)].map(m=>m[1]),['לקוחות','הזמנות','פגישות','תוכן האתר']);
 }
 assert.ok(pages[1].includes('href="/admin/"'));
});
test('the admin installs as an app without revealing itself or storing data',()=>{
 for(const html of pages)assert.match(html,/rel="manifest" href="\/gestion\/manifest\.webmanifest" crossorigin="use-credentials"/);
 const m=JSON.parse(read('gestion/manifest.webmanifest'));
 assert.equal(m.start_url,'/gestion/');assert.equal(m.display,'standalone');
 for(const i of m.icons)assert.ok(readFileSync(new URL('..'+i.src,import.meta.url)).length>500);
 assert.doesNotMatch(read('gestion/sw.js'),/caches\.|indexedDB/);
 for(const p of ['index.html','fr/index.html'])assert.doesNotMatch(read(p),/webmanifest|\/gestion/);
});
