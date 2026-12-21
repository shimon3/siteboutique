import test from 'node:test';
import assert from 'node:assert/strict';
import {validateClient,validateOrder} from '../functions/_crm_validation.mjs';
const uuid='123e4567-e89b-42d3-a456-426614174000';
test('client validation trims and defaults status',()=>{
 const result=validateClient({display_name:'  Example Client  '});
 assert.equal(result.ok,true);
 assert.equal(result.value.display_name,'Example Client');
 assert.equal(result.value.status,'lead');
});
test('client validation rejects invalid email and oversized notes',()=>{
 assert.equal(validateClient({display_name:'A',email:'bad'}).ok,false);
 assert.equal(validateClient({display_name:'A',notes:'x'.repeat(4001)}).ok,false);
});
test('order validation accepts integer agorot',()=>{
 const result=validateOrder({client_id:uuid,title:'Support',amount_agorot:12500});
 assert.equal(result.ok,true);
 assert.equal(result.value.amount_agorot,12500);
});
test('order validation rejects negative, fractional and nonnumeric prices',()=>{
 for(const amount_agorot of [-1,1.5,'100',Number.MAX_SAFE_INTEGER+1]){
  assert.equal(validateOrder({client_id:uuid,title:'Support',amount_agorot}).ok,false);
 }
});

test('order validation rejects malformed UUID identifiers',()=>{
 for(const client_id of ['-'.repeat(36),'a'.repeat(36),'123e4567e89b42d3a456426614174000','123e4567-e89b-42d3-0456-426614174000','123e4567-e89b-02d3-a456-426614174000']){
  assert.equal(validateOrder({client_id,title:'Support'}).ok,false,client_id);
 }
});
