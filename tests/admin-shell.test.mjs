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
