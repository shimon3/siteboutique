import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/_middleware.js';
import {issueSession} from '../functions/_admin_gate.js';

const secret='only-for-local-crm-middleware-tests-012345';
const url='https://shmueldigital.com';
const env={CRM_DB:{},ADMIN_COOKIE_SECRET:secret};
async function context(path,{method='GET',role=null,headers={}}={}){
 const cookie=role ? (await issueSession(env,role,3600)).split(';')[0] : null;
 const request=new Request(url+path,{method,headers:{...(cookie?{cookie}:{}),...headers}});
 let calls=0;
 return {context:{request,env,async next(){calls++;return new Response('protected content',{status:200});},waitUntil(){}},calls:()=>calls};
}
test('CRM UI remains hidden without MFA and permits MFA owner',async()=>{
 const denied=await context('/gestion/');
 assert.equal((await onRequest(denied.context)).status,404);
 assert.equal(denied.calls(),0);
 const wrong=await context('/gestion/',{role:'admin'});
 assert.equal((await onRequest(wrong.context)).status,404);
 assert.equal(wrong.calls(),0);
 const ok=await context('/gestion/',{role:'admin-mfa'});
 const res=await onRequest(ok.context);
 assert.equal(res.status,200);
 assert.equal(ok.calls(),1);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.match(res.headers.get('x-robots-tag'),/noindex/);
});
test('CRM API mutations require same origin and x-crm header',async()=>{
 const denied=await context('/api/crm/clients',{method:'POST',role:'admin-mfa',headers:{origin:url}});
 assert.equal((await onRequest(denied.context)).status,403);
 assert.equal(denied.calls(),0);
 const cross=await context('/api/crm/clients',{method:'POST',role:'admin-mfa',headers:{origin:'https://other.example','x-crm':'1'}});
 assert.equal((await onRequest(cross.context)).status,403);
 assert.equal(cross.calls(),0);
 const missingOrigin=await context('/api/crm/clients',{method:'POST',role:'admin-mfa',headers:{'x-crm':'1'}});
 assert.equal((await onRequest(missingOrigin.context)).status,403);
 const allowed=await context('/api/crm/clients',{method:'POST',role:'admin-mfa',headers:{origin:url,'x-crm':'1'}});
 assert.equal((await onRequest(allowed.context)).status,200);
 assert.equal(allowed.calls(),1);
});
test('CRM requires its dedicated database binding',async()=>{
 const x=await context('/gestion/',{role:'admin-mfa'});
 x.context.env={ADMIN_COOKIE_SECRET:secret};
 assert.equal((await onRequest(x.context)).status,404);
 assert.equal(x.calls(),0);
});
