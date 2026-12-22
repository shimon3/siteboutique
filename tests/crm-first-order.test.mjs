import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {issueSession} from '../functions/_admin_gate.js';
import {handleCrmCollection} from '../functions/_crm_api.mjs';

const secret='crm-test-only-cookie-secret-0123456789';
const id='11111111-1111-4111-8111-111111111111';
function env(status,failPromotion=false){
 const state={status,orders:0};
 return {state,ADMIN_COOKIE_SECRET:secret,CRM_DB:{prepare:sql=>({bind(...args){return {
  first:async()=>({id}),
  run:async()=>{
   if(sql.startsWith('INSERT INTO crm_orders')){state.orders++;return;}
   assert.match(sql,/SET status='active'.*WHERE id=\? AND status='lead'$/);assert.deepEqual(args,[id]);
   if(failPromotion)throw Error('down');
   if(state.status==='lead')state.status='active';
  }};}})}};
}
async function order(e){
 const cookie=(await issueSession({ADMIN_COOKIE_SECRET:secret},'admin-mfa',3600)).split(';')[0];
 return handleCrmCollection(new Request('https://shmueldigital.com/api/crm/orders',{method:'POST',headers:{cookie,origin:'https://shmueldigital.com','content-type':'application/json','x-crm':'1'},body:JSON.stringify({client_id:id,title:'Site',amount_agorot:1000})}),e,'orders');
}
test('a first order turns a prospect into an active client, and leaves archived clients alone',async()=>{
 for(const [before,after] of [['lead','active'],['active','active'],['archived','archived']]){
  const e=env(before);assert.equal((await order(e)).status,201);assert.deepEqual(e.state,{status:after,orders:1});
 }
});
test('an order stays created once when the status change fails',async()=>{
 const e=env('lead',true);assert.equal((await order(e)).status,201);assert.equal(e.state.orders,1);
});
test('WhatsApp numbers are international, and ambiguous numbers get no link',()=>{
 const js=readFileSync(new URL('../gestion/app.js',import.meta.url),'utf8');
 const convert=Function(js.match(/function whatsappNumber[\s\S]*?\n}\n/)[0]+'return whatsappNumber')();
 for(const [phone,expected] of [['050-000 0000','972500000000'],['+972 50-000-0000','972500000000'],['+972 (0)50 000 0000','972500000000'],['972500000000','972500000000'],['00972500000000','972500000000'],['+33 6 00 00 00 00','33600000000'],['+33 (0)6 00 00 00 00','33600000000'],['06 00 00 00 00',''],['1234',''],['',''],[null,'']])assert.equal(convert(phone),expected,String(phone));
});
