// Installed app: nothing is cached and no customer data is stored on the phone.
// It only replaces two dead ends: no network, and the "not found" page shown once the 7-day session ends.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const page=(title,text)=>new Response('<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+'</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fa;color:#101c38;font:18px/1.6 system-ui,sans-serif}main{max-width:380px;padding:24px}h1{font-size:26px;margin:0 0 8px}button{font:inherit;font-weight:700;background:#0b5fe8;color:#fff;border:0;border-radius:4px;padding:12px 22px;margin-top:12px}</style><main><h1>'+title+'</h1><p>'+text+'</p><button onclick="location.reload()">ניסיון נוסף</button></main></html>',{headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store'}});
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate')return;
 event.respondWith(fetch(event.request).then(
  res=>res.status===404?page('צריך להתחבר מחדש','החיבור נגמר אחרי 7 ימים. פותחים ב‑Chrome את כתובת הכניסה הסודית, מתחברים, וחוזרים לכאן.'):res,
  ()=>page('אין חיבור לאינטרנט','בודקים את הרשת ומנסים שוב.')));
});
