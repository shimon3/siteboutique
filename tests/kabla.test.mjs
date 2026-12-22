import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/api/crm/kabla.js';
import {handleCrmCollection} from '../functions/_crm_api.mjs';
import {issueSession} from '../functions/_admin_gate.js';

const base='https://kabla-test.invalid',C='11111111-1111-4111-8111-111111111111',O='22222222-2222-4222-8222-222222222222';
const KEY='test-key-never-real-0123456789';
async function setup(t,answer){
 const db=new DatabaseSync(':memory:');
 for(const f of ['0001_crm','0004_crm_order_payment','0005_crm_kabla'])db.exec(readFileSync(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'));
 db.exec(`INSERT INTO crm_clients(id,display_name) VALUES('${C}','Dana');INSERT INTO crm_orders(id,client_id,title,amount_agorot) VALUES('${O}','${C}','Site',150050)`);
 const env={ADMIN_COOKIE_SECRET:'local-kabla-fixture-never-used-on-a-site',KABLA_API_KEY:KEY,CRM_DB:{prepare:sql=>({bind:(...a)=>{const s=db.prepare(sql);return {first:async()=>s.get(...a)??null,run:async()=>s.run(...a),all:async()=>({results:s.all(...a)})};}})}};
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{calls.push({url,key:init.headers['idempotency-key'],body:init.body,auth:init.headers.authorization});return answer(url,calls.length);});
 const cookie=(await issueSession(env,'admin-mfa',3600)).split(';')[0];
 const headers={cookie,origin:base,'x-crm':'1','content-type':'application/json'};
 const post=async(body,h={})=>{const r=await onRequest({env,request:new Request(base+'/api/crm/kabla',{method:'POST',headers:{...headers,...h},body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
 const patch=async body=>(await handleCrmCollection(new Request(base+'/api/crm/orders',{method:'PATCH',headers,body:JSON.stringify(body)}),env,'orders')).status;
 return {db,env,calls,post,patch,row:()=>db.prepare('SELECT * FROM crm_orders').get()};
}
const doc=()=>Response.json({ok:true,document:{id:'d1',number:7,type:'receipt',status:'issued',totals:{total:1500.5}}},{status:201});
const issue={action:'issue',order_id:O,name:'Dana Levi',method:'bit',email:'dana@example.com',amount_agorot:150050};

test('issues once with the stored amount, then e-mails and marks the order paid',async t=>{
 const {calls,post,patch,row}=await setup(t,url=>url.endsWith('/send')?Response.json({ok:true}):doc());
 const r=await post(issue);
 assert.deepEqual([r.status,r.body],[201,{number:'7',sent:true,mismatch:false}]);
 assert.equal(calls[0].url,'https://kabla.co.il/api/v1/receipts');assert.equal(calls[0].auth,'Bearer '+KEY);assert.ok(calls[0].key);
 assert.deepEqual(JSON.parse(calls[0].body),{customer:{name:'Dana Levi'},items:[{description:'Site',quantity:1,unitPrice:1500.5}],payments:[{method:'bit',amount:1500.5}]});
 assert.equal(calls[1].url,'https://kabla.co.il/api/v1/documents/d1/send');assert.deepEqual(JSON.parse(calls[1].body),{to:'dana@example.com'});
 assert.deepEqual([row().paid,row().receipt_number,row().kabla_document_id],[1,'7','d1']);
 assert.equal((await post(issue)).status,409);assert.equal(calls.length,2);
 // The issued receipt locks money fields; the rest stays editable.
 const edit={id:O,title:'New',description:'',status:'delivered',amount_agorot:150050,paid:true,receipt_number:'7'};
 assert.equal(await patch({...edit,amount_agorot:1}),409);assert.equal(await patch({...edit,paid:false,receipt_number:''}),409);
 assert.equal(await patch({...edit,receipt_number:'8'}),409);assert.equal(await patch(edit),200);assert.equal(row().title,'New');
 assert.deepEqual((await post({action:'send',order_id:O,email:'x@example.com'})).body,{number:'7',sent:true});
});
test('a lost answer is replayed with the same key and body, never reissued',async t=>{
 let up=false;
 const {db,calls,post,patch,row}=await setup(t,()=>{if(!up)throw Error('timeout');return doc();});
 assert.deepEqual((await post(issue)).body,{error:'receipt_unknown'});
 assert.equal(row().paid,0);assert.ok(row().kabla_key);
 assert.equal(await patch({id:O,title:'Site',description:'',status:'draft',amount_agorot:5,paid:false,receipt_number:''}),409);
 up=true;
 const r=await post({...issue,name:'Other',method:'transfer',email:''});
 assert.deepEqual(r.body,{number:'7',sent:null,mismatch:false});
 assert.equal(calls[1].key,calls[0].key);assert.equal(calls[1].body,calls[0].body);
 db.exec("UPDATE crm_orders SET receipt_number=NULL,kabla_document_id=NULL,paid=0,kabla_requested_at='2020-01-01T00:00:00.000Z'");
 assert.deepEqual((await post(issue)).body,{error:'receipt_check_manually'});assert.equal(calls.length,2);
});
test('a refused first attempt can be corrected; a refused retry stays uncertain',async t=>{
 let status=402;
 const {post,row,calls}=await setup(t,()=>{if(status===0)throw Error('x');return Response.json({error:'e'},{status});});
 for(const [s,e] of [[402,'kabla_subscription'],[401,'kabla_key'],[403,'kabla_scope'],[400,'kabla_refused'],[429,'kabla_limit']]){
  status=s;assert.deepEqual((await post(issue)).body,{error:e});assert.equal(row().kabla_key,null);
 }
 assert.equal(new Set(calls.map(c=>c.key)).size,5);
 for(const s of [500,0]){status=s;assert.deepEqual((await post(issue)).body,{error:'receipt_unknown'});}
 status=401;assert.deepEqual((await post(issue)).body,{error:'receipt_unknown'});assert.ok(row().kabla_key);
});
test('two simultaneous clicks create one attempt',async t=>{
 const {calls,post}=await setup(t,async()=>{await new Promise(r=>setTimeout(r,20));return doc();});
 const both=await Promise.all([post({...issue,email:''}),post({...issue,email:''})]);
 assert.equal(new Set(calls.map(c=>c.key)).size,1);assert.ok(both.some(r=>r.status===201));
});
test('invalid, changed, cancelled and foreign requests never reach Kabla',async t=>{
 const {db,env,calls,post}=await setup(t,doc);
 for(const bad of [{name:''},{method:'cash'},{email:'x'},{order_id:'1'},{action:'other'}])assert.equal((await post({...issue,...bad})).status,400);
 assert.deepEqual((await post({...issue,amount_agorot:1})).body,{error:'amount_changed'});
 assert.equal((await post({...issue,order_id:C})).status,404);
 assert.equal((await post(issue,{origin:'https://other.example'})).status,403);
 assert.equal((await post(issue,{'x-crm':''})).status,403);
 assert.equal((await post(issue,{cookie:''})).status,404);
 db.exec("UPDATE crm_orders SET status='cancelled'");assert.equal((await post(issue)).status,409);
 db.exec("UPDATE crm_orders SET status='draft',amount_agorot=0");assert.deepEqual((await post({...issue,amount_agorot:0})).body,{error:'amount_missing'});
 delete env.KABLA_API_KEY;assert.equal((await post(issue)).status,503);
 assert.equal(calls.length,0);
});
test('a failed e-mail keeps the receipt, and status never shows the key',async t=>{
 const {env,post,row}=await setup(t,url=>url.endsWith('/send')?Response.json({ok:false},{status:502}):url.endsWith('/me')?Response.json({ok:true,business:{name:'Shop',isSandbox:true}}):doc());
 assert.deepEqual((await post(issue)).body,{number:'7',sent:false,mismatch:false});assert.equal(row().paid,1);
 const cookie=(await issueSession(env,'admin-mfa',60)).split(';')[0];
 const text=await (await onRequest({env,request:new Request(base+'/api/crm/kabla',{headers:{cookie}})})).text();
 assert.deepEqual(JSON.parse(text),{configured:true,ok:true,sandbox:true,name:'Shop'});assert.doesNotMatch(text,new RegExp(KEY));
});
