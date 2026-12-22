import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../gestion/index.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../gestion/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../gestion/style.css',import.meta.url),'utf8');
test('CRM UI is Hebrew RTL and noindex',()=>{
 assert.match(html,/<html lang="he" dir="rtl">/);
 assert.match(html,/name="robots" content="noindex,nofollow"/);
});
test('CRM UI provides clients and orders panels',()=>{
 for(const id of ['clients-panel','orders-panel','clients-body','orders-body','editor-form'])assert.ok(html.includes('id="'+id+'"'));
});
test('CRM UI uses authenticated same-origin API and safe text rendering',()=>{
 assert.match(js,/credentials:'same-origin'/);
 assert.match(js,/textContent=/);
 assert.doesNotMatch(js,/innerHTML\s*=/);
 assert.doesNotMatch(js,/localStorage|sessionStorage/);
});
test('CRM UI has responsive styling',()=>{
 assert.match(css,/@media\(max-width:650px\)/);
});

test('CRM UI supports client notes and order descriptions with safe field limits',()=>{
 assert.match(js,/longField\('הערות','notes'\)/);
 assert.match(js,/longField\('תיאור ההזמנה','description'\)/);
 assert.match(js,/input\.maxLength=4000/);
 assert.match(js,/detail\(name,c\.notes\)/);
 assert.match(js,/detail\(title,o\.description\)/);
});

test('order status has an accessible control and submits only ID and status',()=>{
 assert.match(js,/edit\.setAttribute\('aria-label'/);
 assert.match(js,/api\('orders','PATCH',\{id:form\.dataset\.orderId,status:data\.status\}\)/);
 assert.match(html,/id="editor-error"[^>]*role="alert"/);
});
