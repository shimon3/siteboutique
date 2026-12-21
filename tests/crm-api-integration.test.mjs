import test from 'node:test';
import assert from 'node:assert/strict';
import {issueSession} from '../functions/_admin_gate.js';
import {handleCrmCollection} from '../functions/_crm_api.mjs';

const secret='crm-test-only-cookie-secret-0123456789';
function database(){
 const clients=new Map(),orders=new Map();
 return {
  clients,orders,
  prepare(sql){
   let args=[];
   return {
    bind(...values){args=values;return this;},
    async all(){
     if(sql.includes('FROM crm_clients'))return {results:[...clients.values()].map(({notes,...v})=>v)};
     if(sql.includes('FROM crm_orders'))return {results:[...orders.values()]};
     throw Error('unexpected SELECT');
    },
    async first(){
     if(sql==='SELECT id FROM crm_clients WHERE id=?')return clients.has(args[0])?{id:args[0]}:null;
     throw Error('unexpected first');
    },
    async run(){
     if(sql.startsWith('INSERT INTO crm_clients')){
      const [id,display_name,email,phone,company,notes,status]=args;
      clients.set(id,{id,display_name,email,phone,company,notes,status});
     }else if(sql.startsWith('INSERT INTO crm_orders')){
      const [id,client_id,title,description,status,amount_agorot]=args;
      orders.set(id,{id,client_id,title,description,status,amount_agorot,currency:'ILS'});
     }else throw Error('unexpected write');
     return {success:true};
    }
   };
  }
 };
}
const env=()=>({CRM_DB:database(),ADMIN_COOKIE_SECRET:secret});
async function request(method,entity,body,who='admin-mfa',extra={}){
 const cookie=await issueSession({ADMIN_COOKIE_SECRET:secret},who,3600);
 return new Request('https://shmueldigital.com/api/crm/'+entity,{
  method,
  headers:{cookie:cookie.split(';')[0],origin:'https://shmueldigital.com',...(body?{'content-type':'application/json','x-crm':'1'}:{}),...extra},
  ...(body?{body:JSON.stringify(body)}:{})
 });
}
test('authenticated CRM client and order creation plus listing',async()=>{
 const e=env();
 const create=await handleCrmCollection(await request('POST','clients',{display_name:'Test Client',status:'lead'}),e,'clients');
 assert.equal(create.status,201);
 const {id}=await create.json();
 assert.equal(e.CRM_DB.clients.size,1);
 const order=await handleCrmCollection(await request('POST','orders',{client_id:id,title:'Support',amount_agorot:5000}),e,'orders');
 assert.equal(order.status,201);
 const list=await handleCrmCollection(await request('GET','orders'),e,'orders');
 assert.equal(list.status,200);
 assert.equal((await list.json()).items[0].amount_agorot,5000);
});
test('CRM rejects non-admin session and cross-origin writes',async()=>{
 const e=env();
 const payload={display_name:'Blocked'};
 const wrongRole=await handleCrmCollection(await request('POST','clients',payload,'visitor'),e,'clients');
 assert.equal(wrongRole.status,404);
 const crossSite=await handleCrmCollection(await request('POST','clients',payload,'admin-mfa',{origin:'https://other.example'}),e,'clients');
 assert.equal(crossSite.status,403);
 const nullOrigin=await handleCrmCollection(await request('POST','clients',payload,'admin-mfa',{origin:'null'}),e,'clients');
 assert.equal(nullOrigin.status,403);
 assert.equal(e.CRM_DB.clients.size,0);
});
test('CRM rejects missing CSRF header and malformed payload',async()=>{
 const e=env();
 const noHeader=await handleCrmCollection(await request('POST','clients',{display_name:'Blocked'},'admin-mfa',{'x-crm':'0'}),e,'clients');
 assert.equal(noHeader.status,403);
 const invalid=await handleCrmCollection(await request('POST','clients',{display_name:''}),e,'clients');
 assert.equal(invalid.status,400);
 assert.equal(e.CRM_DB.clients.size,0);
});
test('CRM rejects orders for unknown clients',async()=>{
 const e=env();
 const response=await handleCrmCollection(await request('POST','orders',{client_id:'123e4567-e89b-42d3-a456-426614174000',title:'Test'}),e,'orders');
 assert.equal(response.status,404);
 assert.equal(e.CRM_DB.orders.size,0);
});

test('CRM refuses missing database, absent cookie and unsupported methods',async()=>{
 const e=env();
 const noDb=await handleCrmCollection(await request('GET','clients'),{ADMIN_COOKIE_SECRET:secret},'clients');
 assert.equal(noDb.status,503);
 const anonymous=new Request('https://shmueldigital.com/api/crm/clients');
 const unauth=await handleCrmCollection(anonymous,e,'clients');
 assert.equal(unauth.status,404);
 const method=await handleCrmCollection(await request('DELETE','clients'),e,'clients');
 assert.equal(method.status,405);
 assert.equal(e.CRM_DB.clients.size,0);
});
test('CRM rejects missing Origin even with valid MFA and CSRF header',async()=>{
 const e=env();
 const req=await request('POST','clients',{display_name:'Blocked'});
 req.headers.delete('origin');
 const result=await handleCrmCollection(req,e,'clients');
 assert.equal(result.status,403);
 assert.equal(e.CRM_DB.clients.size,0);
});
test('CRM never exposes internal database errors to the browser',async()=>{
 const e=env();
 e.CRM_DB.prepare=()=>{throw new Error('secret SQL details');};
 const response=await handleCrmCollection(await request('GET','clients'),e,'clients');
 assert.equal(response.status,500);
 const body=await response.text();
 assert.match(body,/internal_error/);
 assert.doesNotMatch(body,/secret SQL details/);
});
