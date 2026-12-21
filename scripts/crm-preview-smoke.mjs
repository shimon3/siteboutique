// Read-only CRM smoke check for an isolated Pages preview.
// Usage: CRM_TEST_URL=https://preview.example node scripts/crm-preview-smoke.mjs
// Never supply production cookies, secrets or customer data.
const base=process.env.CRM_TEST_URL;
if(!base)throw new Error('CRM_TEST_URL is required (isolated preview only)');
const url=new URL(base);
if(url.protocol!=='https:' || !url.hostname || /^(www\.)?shmueldigital\.com$/i.test(url.hostname))throw new Error('Refusing production or non-HTTPS URL');
const htmlTitle=html=>html.match(/<title>([^<]*)<\/title>/i)?.[1];
const homepage=await fetch(new URL('/',url),{redirect:'manual',signal:AbortSignal.timeout(15000)});
const publicTitle=homepage.status===200 ? htmlTitle(await homepage.text()) : null;
let failures=0;
for(const path of ['/gestion/','/api/crm/clients','/api/crm/orders','/api/crm/appointments']){
 const res=await fetch(new URL(path,url),{redirect:'manual',headers:{accept:'text/html'},signal:AbortSignal.timeout(15000)});
 // Preview deliberately masks private routes with the public landing page.
 const body=await res.text();
 const isPublicFallback=res.status===200 && publicTitle &&
  res.headers.get('content-type')?.startsWith('text/html') &&
  htmlTitle(body)===publicTitle && !body.includes('id="editor-form"');
 const ok=res.status===404 || isPublicFallback;
 console.log(path, 'anonymous:',res.status,ok?'PASS':'FAIL');
 if(!ok)failures++;
}
if(failures)process.exitCode=1;
