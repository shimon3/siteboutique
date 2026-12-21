import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {stableVersion,snapshotRelease,nextSnapshot,validateSnapshot} from '../functions/_lib/rapido-release.mjs';
import {onRequest} from '../functions/api/rapido-release.js';
import {syncRelease} from '../scripts/sync-rapido-release.mjs';
const releaseBase='https://github.com/shimon3/rapido/releases';
function fixture(version='1.2.2',id=411332274,date='2026-10-13T05:58:45Z'){
  return {id,draft:false,prerelease:false,published_at:date,tag_name:'v'+version,
    html_url:releaseBase+'/tag/v'+version,assets:['Rapido-Setup-'+version+'.exe','Rapido-'+version+'-portable.zip'].map(name=>({name,size:100,state:'uploaded',browser_download_url:releaseBase+'/download/v'+version+'/'+name}))};
}
const current=JSON.parse(readFileSync(new URL('../rapido-release.json',import.meta.url),'utf8'));
test('the checked-in stable snapshot is valid',()=>assert.ok(validateSnapshot(current)));
test('accepts current and future stable Windows releases',()=>{
  assert.equal(stableVersion(fixture()),'1.2.2');assert.equal(stableVersion(fixture('1.3.0')),'1.3.0');
});
test('rejects draft, prerelease, missing assets and untrusted links/tags',()=>{
  const base=fixture();
  for(const changes of [{draft:true},{prerelease:true},{tag_name:'v1.3.0-beta.2'},{tag_name:'v1.2.2<script>'},
    {html_url:'https://example.com/'},{assets:[]},{assets:[{...base.assets[0],browser_download_url:'https://example.com/x.exe'},base.assets[1]]},
    {published_at:null},{assets:[{...base.assets[0],state:'new'},base.assets[1]]}])assert.equal(stableVersion({...base,...changes}),null);
});
test('rejects downgrade and same-version replacement; advances only a newer validated release',()=>{
  const base=snapshotRelease(fixture());
  assert.equal(nextSnapshot(base,fixture()),base);
  assert.throws(()=>nextSnapshot(base,fixture('1.1.0',3)));
  assert.throws(()=>nextSnapshot(base,fixture('1.2.2',3)));
  assert.throws(()=>nextSnapshot(base,{...fixture('1.3.0',3),prerelease:true}));
  assert.equal(nextSnapshot(base,fixture('1.10.0',3)).version,'1.10.0');
});
test('API uses only its own deployment assets even when arbitrary external fetch would fail',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('external network down')});
  const response=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release?random=1',{headers:{Cookie:'private'}}),
    env:{ASSETS:{fetch:async req=>{assert.equal(req.url,'https://shmueldigital.com/rapido-release.json');assert.equal(req.headers.has('Cookie'),false);return Response.json(current)}}}});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{version:current.version,published_at:current.published_at});
});
test('malformed or unavailable snapshot and wrong methods fail closed',async()=>{
  for(const asset of [new Response('bad',{status:404}),Response.json({...current,version:'1.3.0-beta.2'}),new Response('bad')]){
    const r=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release'),env:{ASSETS:{fetch:async()=>asset}}});
    assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');
  }
  const r=await onRequest({request:new Request('https://shmueldigital.com/api/rapido-release',{method:'POST'})});
  assert.equal(r.status,405);
});
test('synchronizer writes only a newer validated snapshot; outage and beta preserve bytes',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'rapido-release-')),file=join(dir,'snapshot.json');
  try{
    const base=JSON.stringify(snapshotRelease(fixture()),null,2)+'\n';await writeFile(file,base);
    assert.equal(await syncRelease({file,fetcher:async()=>Response.json(fixture())}),false);
    for(const bad of [new Response('limited',{status:429}),Response.json({...fixture('1.3.0'),prerelease:true}),Response.json(fixture('1.1.0'))]){
      await assert.rejects(syncRelease({file,fetcher:async()=>bad}));assert.equal(await readFile(file,'utf8'),base);
    }
    assert.equal(await syncRelease({file,token:'fixture-token',fetcher:async (url,opts)=>{
      assert.equal(url,'https://api.github.com/repos/shimon3/rapido/releases/latest');assert.equal(opts.redirect,'error');
      assert.equal(opts.headers.Authorization,'Bearer fixture-token');return Response.json(fixture('1.3.0',7));}}),true);
    assert.equal(JSON.parse(await readFile(file,'utf8')).version,'1.3.0');
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('rendered version fields update safely or preserve the reference version',async()=>{
  const src=readFileSync(new URL('../index.html',import.meta.url),'utf8').split('<script>')[1].split('(function(){\n  var f=')[0];
  for(const [reply,expected] of [[{version:'1.3.0'},'1.3.0'],[{version:'1.3.0-beta.2'},'1.2.2'],[null,'1.2.2']]){
    const hero={dataset:{prefix:'v'},textContent:'v1.2.2'},card={dataset:{},textContent:'1.2.2'},label={textContent:'reference'};
    vm.runInNewContext(src,{fetch:async()=>({ok:!!reply,json:async()=>reply}),document:{querySelectorAll:()=>[hero,card],getElementById:()=>label}});
    await new Promise(resolve=>setImmediate(resolve));assert.equal(hero.textContent,'v'+expected);assert.equal(card.textContent,expected);
    assert.equal(label.textContent,expected==='1.3.0'?'גרסה יציבה שאומתה':'reference');
  }
});
