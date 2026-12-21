import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stableVersion,onRequest} from '../functions/api/rapido-release.js';
const releaseBase='https://github.com/shimon3/rapido/releases';
function fixture(version='1.2.2') {
  return {draft:false,prerelease:false,published_at:'2026-10-13T05:58:45Z',tag_name:'v'+version,
    html_url:releaseBase+'/tag/v'+version,assets:['Rapido-Setup-'+version+'.exe','Rapido-'+version+'-portable.zip'].map(name=>({name,size:100,state:'uploaded',browser_download_url:releaseBase+'/download/v'+version+'/'+name}))};
}
test('accepts current and future stable Windows releases',()=>{
  assert.equal(stableVersion(fixture()),'1.2.2');
  assert.equal(stableVersion(fixture('1.3.0')),'1.3.0');
});
test('rejects draft, prerelease, missing assets and untrusted links/tags',()=>{
  const base=fixture();
  for(const changes of [{draft:true},{prerelease:true},{tag_name:'v1.3.0-beta.2'},{tag_name:'v1.2.2<script>'},
    {html_url:'https://example.com/'},{assets:[]},{assets:[{...base.assets[0],browser_download_url:'https://example.com/x.exe'},base.assets[1]]},
    {published_at:null},{assets:[{...base.assets[0],state:'new'},base.assets[1]]}]) {
    assert.equal(stableVersion({...base,...changes}),null);
  }
});
test('public endpoint never forwards cookies/credentials and caches only validated results',async t=>{
  const keyUrls=[],cached=[],waits=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,'https://api.github.com/repos/shimon3/rapido/releases/latest');
    assert.equal(opts.redirect,'error');
    assert.equal(Object.hasOwn(opts.headers,'Cookie'),false);
    assert.equal(Object.hasOwn(opts.headers,'Authorization'),false);
    return Response.json(fixture());
  });
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{default:{match:async key=>{keyUrls.push(key.url);return undefined},put:async(key,res)=>cached.push([key.url,await res.json()])}}});
  try{
    const out=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release?random=1',{headers:{Cookie:'private'}}),waitUntil:p=>waits.push(p)});
    await Promise.all(waits);
    assert.equal(out.status,200);
    assert.deepEqual(await out.json(),{version:'1.2.2'});
    assert.deepEqual(keyUrls,['https://shmueldigital.com/api/rapido-release']);
    assert.deepEqual(cached,[['https://shmueldigital.com/api/rapido-release',{version:'1.2.2'}]]);
  }finally{delete globalThis.caches;}
});
test('upstream outage, rate limit, prerelease, bad JSON and wrong methods fail closed',async t=>{
  const responses=[new Response('bad',{status:429}),Response.json({...fixture(),prerelease:true}),new Response('bad')];
  t.mock.method(globalThis,'fetch',async()=>responses.shift());
  for(let i=0;i<3;i++){
    const res=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release')});
    assert.equal(res.status,503);
    assert.equal(res.headers.get('cache-control'),'no-store');
  }
  const res=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release',{method:'POST'})});
  assert.equal(res.status,405);
});
test('cached good metadata survives without a new upstream request',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('must not fetch')});
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{default:{match:async()=>Response.json({version:'1.2.2'})}}});
  try{
    const response=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release')});
    assert.deepEqual(await response.json(),{version:'1.2.2'});
  }finally{delete globalThis.caches;}
});
test('rendered version fields update safely or preserve the reference version',async()=>{
  const src=readFileSync(new URL('../index.html',import.meta.url),'utf8').split('<script>')[1].split('(function(){\n  var f=')[0];
  for(const [reply,expected] of [[{version:'1.3.0'},'1.3.0'],[{version:'1.3.0-beta.2'},'1.2.2'],[null,'1.2.2']]){
    const hero={dataset:{prefix:'v'},textContent:'v1.2.2'},card={dataset:{},textContent:'1.2.2'},label={textContent:'reference'};
    vm.runInNewContext(src,{fetch:async()=>({ok:!!reply,json:async()=>reply}),document:{querySelectorAll:()=>[hero,card],getElementById:()=>label}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(hero.textContent,'v'+expected);
    assert.equal(card.textContent,expected);
  }
});
