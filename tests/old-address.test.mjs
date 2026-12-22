import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/_middleware.js';
const go=(url,method='GET')=>onRequest({env:{},request:new Request(url,{method}),next:async()=>new Response('page',{headers:{'content-type':'text/plain'}}),waitUntil(){}});
test('the old pages.dev address redirects, previews and the real site do not',async()=>{
 const r=await go('https://pashut-mahshuv.pages.dev/fr/?a=1');
 assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://shmueldigital.com/fr/?a=1');
 const evil=await go('https://pashut-mahshuv.pages.dev//evil.example/x');
 assert.equal(new URL(evil.headers.get('location')).hostname,'shmueldigital.com');
 for(const u of ['https://feat-x.pashut-mahshuv.pages.dev/','https://shmueldigital.com/','https://www.shmueldigital.com/fr/'])assert.equal((await go(u)).status,200);
});
