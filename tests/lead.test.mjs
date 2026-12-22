import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync} from 'node:fs';
import {onRequest} from '../functions/api/lead.js';

const base='https://lead.invalid';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
function setup(){
 const db=new DatabaseSync(':memory:');db.exec(read('migrations/0001_crm.sql'));
 const kv=new Map();
 const env={CONTENT:{get:async k=>kv.get(k)??null,put:async(k,v)=>{kv.set(k,v);}},
  CRM_DB:{prepare:sql=>({bind:(...a)=>({first:async()=>db.prepare(sql).get(...a)??null})})}};
 const send=(body,headers={},method='POST')=>onRequest({env,request:new Request(base+'/api/lead',{method,headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.1',...headers},...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{})})});
 return {db,env,send,rows:()=>db.prepare('SELECT * FROM crm_clients').all()};
}
const good={name:' Dana ',phone:'050-0000000',email:'',message:'Need a site\n<b>x</b>',lang:'fr'};
test('a valid request becomes a lead and nothing else',async()=>{
 const {send,rows}=setup();
 const r=await send({...good,status:'active',id:'chosen',company:'injected'});
 assert.equal(r.status,201);assert.deepEqual(await r.json(),{ok:true});
 const [row]=rows();
 assert.equal(rows().length,1);
 assert.deepEqual([row.display_name,row.phone,row.email,row.company,row.status],['Dana','050-0000000',null,null,'lead']);
 assert.notEqual(row.id,'chosen');
 assert.match(row.notes,/^פנייה מהאתר \(צרפתית\), .+\nNeed a site\n<b>x<\/b>$/);
});
test('bad, foreign and robot requests store nothing',async()=>{
 const {send,rows}=setup();
 for(const bad of [{...good,name:''},{...good,phone:'12'},{...good,phone:5},{...good,message:' '},{...good,message:'x'.repeat(3001)},{...good,email:'nope'},[],null,'{'])
  assert.equal((await send(bad)).status,400);
 assert.equal((await send('x'.repeat(8001))).status,413);
 assert.equal((await send(good,{origin:'https://other.example'})).status,403);
 assert.equal((await send(good,{'content-type':'text/plain'})).status,403);
 assert.equal((await send(null,{},'GET')).status,405);
 assert.equal((await send({...good,botcheck:true})).status,200);
 assert.equal(rows().length,0);
});
test('limits per visitor and per day',async()=>{
 const {send,rows}=setup();
 for(let i=0;i<5;i++)assert.equal((await send(good)).status,201);
 assert.equal((await send(good)).status,429);
 for(let i=0;i<35;i++)assert.equal((await send(good,{'cf-connecting-ip':'198.51.100.'+i})).status,201);
 assert.equal((await send(good,{'cf-connecting-ip':'203.0.113.9'})).status,429);
 assert.equal(rows().length,40);
});
test('missing storage is refused without details',async()=>{
 const {env,send}=setup();env.CRM_DB={prepare(){throw Error('secret detail');}};
 const r=await send(good);assert.equal(r.status,500);assert.deepEqual(await r.json(),{error:'internal_error'});
 delete env.CRM_DB;assert.equal((await send(good)).status,503);
});
test('pages carry the form script, the share image and the admin link',()=>{
 for(const [page,image] of [['index.html','partage-he.png'],['fr/index.html','partage-fr.png']]){
  const html=read(page);
  assert.ok(html.includes('src="/js/contact.js'));
  assert.ok(html.includes('content="https://shmueldigital.com/images/'+image+'" property="og:image"'));
  assert.ok(existsSync(new URL('../images/'+image,import.meta.url)));
  for(const a of ['data-ok','data-fail','data-sending','name="botcheck"'])assert.ok(html.includes(a));
 }
 assert.match(read('admin/index.html'),/href="\/gestion\/"/);
});
