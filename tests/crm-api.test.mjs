import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCrmCollection} from '../functions/_crm_api.mjs';
const req=(method='GET',body)=>new Request('https://shmueldigital.com/api/crm/clients',{method,...(body?{body:JSON.stringify(body),headers:{'content-type':'application/json'}}:{})});
test('CRM refuses requests without a configured database',async()=>{
 const r=await handleCrmCollection(req(),{},'clients');
 assert.equal(r.status,503);
});
test('CRM rejects unsupported methods before database access',async()=>{
 const r=await handleCrmCollection(req('DELETE'),{CRM_DB:{},ADMIN_COOKIE_SECRET:'x'.repeat(40)},'clients');
 assert.equal(r.status,405);
});
test('CRM requires an authenticated session for reads',async()=>{
 const r=await handleCrmCollection(req(),{CRM_DB:{},ADMIN_COOKIE_SECRET:'x'.repeat(40)},'clients');
 assert.equal(r.status,404);
});
test('CRM requires an authenticated session for writes',async()=>{
 const r=await handleCrmCollection(req('POST',{display_name:'Test'}),{CRM_DB:{},ADMIN_COOKIE_SECRET:'x'.repeat(40)},'clients');
 assert.equal(r.status,404);
});

test('CRM fails closed for unknown entity names',async()=>{
 const r=await handleCrmCollection(req(),{CRM_DB:{},ADMIN_COOKIE_SECRET:'x'.repeat(40)},'unknown');
 assert.equal(r.status,404);
 assert.deepEqual(await r.json(),{error:'not_found'});
});
