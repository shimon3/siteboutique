import test from 'node:test';
import assert from 'node:assert/strict';
import {notifyLead,whatsappLink,hasBot} from '../functions/_telegram.mjs';
import {onRequestGet,onRequestPost} from '../functions/api/admin/telegram.js';
import {onRequest as middleware} from '../functions/_middleware.js';
import {onRequest as lead} from '../functions/api/lead.js';

const TOKEN='123456789:'+'A'.repeat(35);
function setup(t,replies={}){
 const kv=new Map(),calls=[];
 const env={TELEGRAM_BOT_TOKEN:TOKEN,CONTENT:{get:async k=>kv.get(k)??null,put:async(k,v)=>{kv.set(k,v);},delete:async k=>{kv.delete(k);}}};
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const method=url.split('/').pop(),body=JSON.parse(init.body);calls.push({url,method,body});
  if(replies.down)throw Error('fail '+url);
  const result=method==='getMe'?{username:'my_bot'}:method==='getUpdates'?(replies.updates?.()??[]):{message_id:1};
  return Response.json({ok:true,result});
 });
 const post=action=>onRequestPost({env,request:new Request('https://x.invalid/api/admin/telegram',{method:'POST',body:JSON.stringify({action})})});
 return {env,kv,calls,post};
}
test('linking needs the one-time code sent from a private chat',async t=>{
 let updates=[];
 const {env,kv,post}=setup(t,{updates:()=>updates});
 assert.deepEqual(await (await onRequestGet({env})).json(),{bot:true,linked:false});
 const {url}=await (await post('start')).json();
 const code=new URL(url).searchParams.get('start');
 assert.match(url,/^https:\/\/t\.me\/my_bot\?start=[a-f0-9]{32}$/);
 updates=[{message:{chat:{id:66,type:'private'},text:'/start'}},{message:{chat:{id:67,type:'private'},text:'/start wrong'}},{message:{chat:{id:-5,type:'group'},text:'/start '+code}}];
 assert.deepEqual(await (await post('check')).json(),{linked:false});
 assert.equal(kv.has('telegram_chat'),false);
 updates.push({message:{chat:{id:42,type:'private'},text:'/start '+code}});
 assert.deepEqual(await (await post('check')).json(),{linked:true});
 assert.equal(kv.get('telegram_chat'),'42');
 assert.equal((await post('check')).status,410);
 assert.equal((await post('test')).status,200);
 await post('unlink');assert.equal(kv.has('telegram_chat'),false);
 assert.equal((await post('other')).status,400);
});
test('alerts are plain text and go only to the linked chat',async t=>{
 const {env,kv,calls}=setup(t);
 const l={display_name:'<b>Dana</b>',phone:'050-123 4567',email:null,message:'Hi [x](http://evil)'};
 assert.equal(await notifyLead(env,l,'https://s.invalid'),false);assert.equal(calls.length,0);
 kv.set('telegram_chat','42');
 assert.equal(await notifyLead(env,l,'https://s.invalid'),true);
 assert.equal(calls[0].body.chat_id,'42');assert.equal('parse_mode' in calls[0].body,false);
 assert.match(calls[0].body.text,/<b>Dana<\/b>\n050-123 4567\n\nHi [\s\S]*wa\.me\/972501234567\nGestion : https:\/\/s\.invalid\/gestion\/$/);
 assert.equal(whatsappLink('+972 50 1234567'),'https://wa.me/972501234567');assert.equal(whatsappLink('+33 6 12 34 56 78'),'');
 assert.equal(hasBot({}),false);assert.equal(hasBot({TELEGRAM_BOT_TOKEN:'x/../y'}),false);
});
test('a Telegram failure never blocks a request nor leaks the token',async t=>{
 const {env,kv,post}=setup(t,{down:true});kv.set('telegram_chat','42');
 env.CRM_DB={prepare:()=>({bind:()=>({first:async()=>({id:'1'})})})};
 const r=await lead({env,request:new Request('https://s.invalid/api/lead',{method:'POST',headers:{origin:'https://s.invalid','content-type':'application/json'},body:JSON.stringify({name:'A',phone:'0501234567',message:'m'})})});
 assert.equal(r.status,201);
 for(const a of ['start','test']){const res=await post(a);assert.equal(res.status,502);assert.doesNotMatch(await res.text(),/AAAA|123456789/);}
});
test('the linking route is hidden without an admin session',async()=>{
 const env={ADMIN_COOKIE_SECRET:'x'.repeat(40),ASSETS:{fetch:async()=>new Response('nf',{status:404})}};
 for(const method of ['GET','POST']){
  const r=await middleware({env,request:new Request('https://shmueldigital.com/api/admin/telegram',{method}),next:async()=>new Response('LEAK')});
  assert.notEqual(await r.text(),'LEAK');
 }
});
