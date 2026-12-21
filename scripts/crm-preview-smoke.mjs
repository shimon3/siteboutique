// Read-only CRM smoke check for an isolated Pages preview.
// Usage: CRM_TEST_URL=https://preview.example node scripts/crm-preview-smoke.mjs
// Never supply production cookies, secrets or customer data.
const base=process.env.CRM_TEST_URL;
if(!base)throw new Error('CRM_TEST_URL is required (isolated preview only)');
const url=new URL(base);
if(url.protocol!=='https:' || !url.hostname || /^(www\.)?shmueldigital\.com$/i.test(url.hostname))throw new Error('Refusing production or non-HTTPS URL');
let failures=0;
for(const path of ['/gestion/','/api/crm/clients','/api/crm/orders','/api/crm/appointments']){
 const res=await fetch(new URL(path,url),{redirect:'manual',headers:{accept:'text/html'}});
 const ok=res.status===404;
 console.log(path, 'anonymous:',res.status,ok?'PASS':'FAIL');
 if(!ok)failures++;
}
if(failures)process.exitCode=1;
