import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/_middleware.js';
import {handleCrmCollection} from '../functions/_crm_api.mjs';
import {issueSession} from '../functions/_admin_gate.js';

const base='https://crm-release.invalid';
const secret='local-release-fixture-never-used-on-a-site';
const previewSecret='local-preview-fixture-never-used-on-a-site';

function database(){
 const raw=new DatabaseSync(':memory:');
 for(const name of ['0001_crm','0002_crm_appointments','0003_crm_appointment_cancellations','0004_crm_order_payment','0005_crm_kabla']){
  raw.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 }
 const binding={prepare(sql){return {bind(...args){
  const statement=raw.prepare(sql);
  return {first:()=>statement.get(...args),run:()=>statement.run(...args),all:()=>({results:statement.all(...args)})};
 }};}};
 return {raw,binding};
}

test('release rehearsal: fresh CRM, gated use, rollback and reactivation without data loss',async()=>{
 const live=database(),preview=database();
 const env={ADMIN_COOKIE_SECRET:secret};
 try{
  preview.raw.prepare('INSERT INTO crm_clients(id,display_name) VALUES(?,?)').run('11111111-1111-4111-8111-111111111111','Preview only');
  const token=async(security,role)=>(await issueSession({ADMIN_COOKIE_SECRET:security},role,3600)).split(';')[0];
  const mfa=await token(secret,'admin-mfa');
  const stalePreview=await token(previewSecret,'admin-mfa');
  const passwordOnly=await token(secret,'admin');
  async function call(path,{method='GET',cookie=mfa,body}={}){
   const request=new Request(base+path,{
    method,headers:{...(cookie?{cookie}:{}),...(body?{origin:base,'x-crm':'1','content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
   });
   let dispatched=0;
   const response=await onRequest({request,env,waitUntil(){},async next(){
    dispatched++;
    if(path.startsWith('/api/crm/'))return handleCrmCollection(request,env,path.split('/').pop());
    if(path==='/gestion/')return new Response('CRM workspace');
    return new Response('Public page');
   }});
   return {response,dispatched};
  }
  async function json(path,options,status=200){
   const r=await call(path,options);
   assert.equal(r.response.status,status);
   assert.equal(r.dispatched,1);
   assert.equal(r.response.headers.get('cache-control'),'no-store');
   return r.response.json();
  }
  async function hidden(path,cookie=mfa){
   const r=await call(path,{cookie});
   assert.equal(r.response.status,404);
   assert.equal(r.dispatched,0);
  }
  async function publicPage(){
   const r=await call('/',{cookie:null});
   assert.equal(r.response.status,200);
   assert.equal(await r.response.text(),'Public page');
  }
  await publicPage();
  await hidden('/gestion/');
  await hidden('/api/crm/clients');
  env.CRM_DB=live.binding;
  await hidden('/gestion/',null);
  await hidden('/gestion/',passwordOnly);
  await hidden('/gestion/',stalePreview);
  await hidden('/api/crm/appointments',null);
  const view=await call('/gestion/');
  assert.equal(view.response.status,200);
  assert.equal(await view.response.text(),'CRM workspace');
  assert.match(view.response.headers.get('x-robots-tag'),/noindex/);
  assert.deepEqual(await json('/api/crm/clients'),{items:[]});
  assert.deepEqual(await json('/api/crm/orders'),{items:[]});
  assert.deepEqual(await json('/api/crm/appointments'),{items:[],cancelled:[]});

  const {id:client_id}=await json('/api/crm/clients',{method:'POST',body:{display_name:'Release rehearsal'}},201);
  const {id:orderId}=await json('/api/crm/orders',{method:'POST',body:{client_id,title:'Test work',amount_agorot:0}},201);
  const updated=await json('/api/crm/orders',{method:'PATCH',body:{id:orderId,status:'in_progress'}});
  assert.deepEqual(updated,{id:orderId,status:'in_progress'});
  const {id}=await json('/api/crm/appointments',{method:'POST',body:{client_id,local_date:'2027-01-20',local_time:'09:30'}},201);
  await json('/api/crm/appointments',{method:'PATCH',body:{id,local_date:'2027-01-20',local_time:'10:00'}});
  await json('/api/crm/appointments',{method:'PATCH',body:{id,status:'cancelled'}});

  // The rehearsal removes the binding only; no records are dropped or restored in place.
  delete env.CRM_DB;
  await hidden('/gestion/');
  await hidden('/api/crm/orders');
  await hidden('/api/crm/appointments');
  await publicPage();
  env.CRM_DB=live.binding;
  assert.deepEqual((await json('/api/crm/clients')).items.map(x=>x.display_name),['Release rehearsal']);
  assert.equal((await json('/api/crm/orders')).items[0].status,'in_progress');
  const list=await json('/api/crm/appointments');
  assert.deepEqual(list.items,[]);
  assert.deepEqual(list.cancelled.map(x=>[x.client_id,x.local_time]),[[client_id,'10:00']]);
  assert.equal(live.raw.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.equal(preview.raw.prepare('SELECT count(*) AS n FROM crm_orders').get().n,0);
  assert.deepEqual(preview.raw.prepare('SELECT display_name FROM crm_clients').all().map(x=>x.display_name),['Preview only']);
 }finally{live.raw.close();preview.raw.close();}
});
