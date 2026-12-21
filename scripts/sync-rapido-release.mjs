import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {API,nextSnapshot} from '../functions/_lib/rapido-release.mjs';

const PATH=new URL('../rapido-release.json',import.meta.url);
export async function syncRelease({fetcher=fetch,token='',file=PATH}={}) {
  const previous=JSON.parse(await readFile(file,'utf8'));
  const headers={Accept:'application/vnd.github+json','User-Agent':'ShmuelDigital-Rapido-release'};
  if(token)headers.Authorization='Bearer '+token;
  const response=await fetcher(API,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('GitHub metadata request failed: '+response.status);
  const next=nextSnapshot(previous,await response.json());
  if(next===previous)return false;
  await writeFile(file,JSON.stringify(next,null,2)+'\n','utf8');
  return true;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(await syncRelease({token:process.env.GH_TOKEN||''})?'Stable snapshot updated':'Stable snapshot unchanged');}
  catch(error){
    const safe=/^(GitHub metadata request failed: [1-5]\d\d|Invalid stable release metadata|Invalid existing snapshot|Version rollback or replacement requires manual review)$/.test(error?.message||'')?error.message:'Network, response or local I/O error';
    console.error('Stable release synchronization failed; last validated snapshot retained: '+safe);process.exitCode=1;
  }
}
