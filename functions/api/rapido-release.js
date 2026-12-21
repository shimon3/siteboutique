import {validateSnapshot} from '../_lib/rapido-release.mjs';

// Serve the last independently checked public stable snapshot from our own
// deployment. No third-party request or token is needed at visitor runtime.
export async function onRequest(context) {
  if(context.request.method!=='GET')return new Response('Method Not Allowed',{
    status:405,headers:{Allow:'GET','Cache-Control':'no-store'}
  });
  const headers={'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'};
  try{
    const asset=await context.env.ASSETS.fetch(new Request(new URL('/rapido-release.json',context.request.url)));
    if(!asset.ok)throw new Error('Snapshot unavailable');
    const snapshot=await asset.json();
    if(!validateSnapshot(snapshot))throw new Error('Invalid snapshot');
    return new Response(JSON.stringify({version:snapshot.version,published_at:snapshot.published_at}),
      {status:200,headers});
  }catch{
    return new Response(JSON.stringify({error:'Version unavailable'}),{status:503,headers});
  }
}
