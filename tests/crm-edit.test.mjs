import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,readFileSync} from 'node:fs';
import {handleCrmCollection} from '../functions/_crm_api.mjs';
import {issueSession} from '../functions/_admin_gate.js';

const base='https://crm-edit.invalid',secret='local-edit-fixture-never-used-on-a-site';
const missing='22222222-2222-4222-8222-222222222222';
async function setup(){
 const db=new DatabaseSync(':memory:');
 for(const name of ['0001_crm','0004_crm_order_payment','0005_crm_kabla'])db.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 const env={ADMIN_COOKIE_SECRET:secret,CRM_DB:{prepare:sql=>({bind(...args){const s=db.prepare(sql);return {first:()=>s.get(...args)??null,run:()=>s.run(...args),all:()=>({results:s.all(...args)})};}})}};
 const cookie=(await issueSession(env,'admin-mfa',3600)).split(';')[0];
 const call=async(method,entity,body,headers={})=>{
  const r=await handleCrmCollection(new Request(base+'/api/crm/'+entity,{method,headers:{cookie,...(body?{origin:base,'x-crm':'1','content-type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}),env,entity.split('?')[0]);
  return {status:r.status,body:await r.json()};
 };
 return {db,call};
}
test('client and order edits persist, and notes and descriptions are returned',async()=>{
 const {db,call}=await setup();
 const {body:{id}}=await call('POST','clients',{display_name:'Before',notes:'first note'});
 assert.equal((await call('GET','clients')).body.items[0].notes,'first note');
 const client={id,display_name:'After',company:'Co',email:'',phone:'050',notes:'second note',status:'archived'};
 assert.equal((await call('PATCH','clients',client)).status,200);
 const saved=(await call('GET','clients')).body.items[0];
 assert.deepEqual([saved.display_name,saved.email,saved.notes,saved.status],['After',null,'second note','archived']);
 const {body:{id:order}}=await call('POST','orders',{client_id:id,title:'Site',description:'old',amount_agorot:100});
 const edit={id:order,title:'New site',description:'two pages',status:'delivered',amount_agorot:150050,paid:true,receipt_number:'1001'};
 const before=(await call('GET','orders')).body.items[0];
 assert.deepEqual([before.paid,before.receipt_number],[0,null]);
 assert.equal((await call('PATCH','orders',edit)).status,200);
 const row=(await call('GET','orders')).body.items[0];
 assert.deepEqual([row.title,row.description,row.status,row.amount_agorot,row.client_id,row.client_name,row.paid,row.receipt_number],['New site','two pages','delivered',150050,id,'After',1,'1001']);
 // A quick status change must keep the payment information.
 assert.equal((await call('PATCH','orders',{id:order,status:'in_progress'})).status,200);
 const kept=(await call('GET','orders')).body.items[0];
 assert.deepEqual([kept.status,kept.paid,kept.receipt_number],['in_progress',1,'1001']);
 db.close();
});
test('edits reject partial, invalid, unknown and unauthorized input',async()=>{
 const {db,call}=await setup();
 const client={id:missing,display_name:'A',company:'',email:'',phone:'',notes:'',status:'lead'};
 const order={id:missing,title:'A',description:'',status:'draft',amount_agorot:1,paid:false,receipt_number:''};
 for(const [entity,good] of [['clients',client],['orders',order]]){
  const {status,...partial}=good;
  assert.equal((await call('PATCH',entity,partial)).status,400);
  assert.equal((await call('PATCH',entity,{...good,extra:1})).status,400);
  assert.equal((await call('PATCH',entity,{...good,id:'x'})).status,400);
  assert.equal((await call('PATCH',entity,{...good,status:'other'})).status,400);
  assert.equal((await call('PATCH',entity,good)).status,404);
  assert.equal((await call('PATCH',entity,good,{cookie:''})).status,404);
  assert.equal((await call('PATCH',entity,good,{origin:'https://other.example'})).status,403);
 }
 assert.equal((await call('PATCH','orders',{...order,amount_agorot:-1})).status,400);
 assert.equal((await call('PATCH','orders',{...order,amount_agorot:null})).status,400);
 assert.equal((await call('PATCH','orders',{...order,paid:1})).status,400);
 assert.equal((await call('PATCH','orders',{...order,receipt_number:'5'})).status,400);
 assert.equal((await call('PATCH','orders',{...order,paid:true,receipt_number:'9'.repeat(41)})).status,400);
 db.close();
});
test('payment migration keeps existing orders',()=>{
 const db=new DatabaseSync(':memory:'),sql=n=>readFileSync(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8');
 db.exec(sql('0001_crm'));
 db.exec("INSERT INTO crm_clients(id,display_name) VALUES('c','C');INSERT INTO crm_orders(id,client_id,title,amount_agorot) VALUES('o','c','Old',500)");
 db.exec(sql('0004_crm_order_payment'));
 assert.deepEqual({...db.prepare('SELECT title,amount_agorot,paid,receipt_number FROM crm_orders').get()},{title:'Old',amount_agorot:500,paid:0,receipt_number:null});
 assert.throws(()=>db.exec('UPDATE crm_orders SET paid=2'));
 db.close();
});
test('lists are paged without losing or repeating records',async()=>{
 const {db,call}=await setup();
 const insert=db.prepare('INSERT INTO crm_clients(id,display_name) VALUES(?,?)');
 for(let i=0;i<450;i++)insert.run('id-'+i,'Client '+i);
 const seen=[];let offset=0;
 do{const {body}=await call('GET','clients?offset='+offset);seen.push(...body.items.map(x=>x.id));offset=body.next;}while(offset);
 assert.equal(seen.length,450);
 assert.equal(new Set(seen).size,450);
 assert.equal((await call('GET','clients?offset=-1')).status,400);
 db.close();
});
test('unknown URLs have a real 404 page, and crawler files exist',()=>{
 const root=new URL('../',import.meta.url);
 for(const f of ['404.html','robots.txt','sitemap.xml'])assert.ok(existsSync(new URL(f,root)));
 assert.match(readFileSync(new URL('404.html',root),'utf8'),/content="noindex"/);
 assert.doesNotMatch(readFileSync(new URL('robots.txt',root),'utf8'),/gestion|admin/);
});
