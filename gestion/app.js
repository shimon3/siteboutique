// CRM workspace. The server-side middleware MUST authorize all requests.
// Customer data remains in memory for the current view; no browser persistence or embedded secrets.
const $=id=>document.getElementById(id);
const state={clients:[],orders:[],appointments:[],cancelled:[],tab:'clients',filter:''};
const statuses={lead:'מתעניין',active:'פעיל',archived:'בארכיון',draft:'טיוטה',quoted:'הצעת מחיר',approved:'אושר',in_progress:'בטיפול',delivered:'נמסר',cancelled:'בוטל'};
const orderStatuses=['draft','quoted','approved','in_progress','delivered','cancelled'];
function notice(message,error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);$('notice').classList.toggle('done',!error&&message==='הנתונים מעודכנים');}
function cell(tr,value){const td=document.createElement('td');td.textContent=value??'—';if(value==null||value==='')td.className='empty';tr.append(td);return td;}
const money=agorot=>new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS',trailingZeroDisplay:'stripIfInteger'}).format(agorot/100);
function detail(td,value){if(!value)return;const line=document.createElement('p');line.className='detail';line.dir='auto';line.textContent=value;td.append(line);}
function rowButton(td,label,name,open){const button=document.createElement('button');button.type='button';button.className='status-edit';button.textContent=label;button.setAttribute('aria-label',label+': '+name);button.addEventListener('click',open);td.append(button);}
function heading(td){const b=document.createElement('strong');b.className='name';b.textContent=td.textContent;td.replaceChildren(b);}
function avatar(td,name){const a=document.createElement('span');a.className='avatar tone'+[...name].reduce((n,ch)=>n+ch.codePointAt(0),0)%4;a.setAttribute('aria-hidden','true');a.textContent=[...name.trim()][0]??'';td.classList.add('person');td.prepend(a);}
function chip(td,status){const c=document.createElement('span');c.className='chip '+status;c.textContent=td.textContent;td.replaceChildren(c);}
// Where the order stands, from draft to delivered.
function progress(td,status){const at=orderStatuses.indexOf(status);if(status==='cancelled')return;const bar=document.createElement('div');bar.className='steps';bar.setAttribute('aria-hidden','true');for(let i=0;i<5;i++){const step=document.createElement('i');if(i<=at)step.className='on';bar.append(step);}td.append(bar);}
const isOpen=o=>!['delivered','cancelled'].includes(o.status);
// Work the client agreed to and has not paid for yet; drafts and quotes are not owed.
const isUnpaid=o=>!o.paid&&o.amount_agorot>0&&['approved','in_progress','delivered'].includes(o.status);
function renderSummary(ok){
 const values={active:state.clients.filter(c=>c.status==='active').length,lead:state.clients.filter(c=>c.status==='lead').length,open:state.orders.filter(isOpen).length,unpaid:money(state.orders.filter(isUnpaid).reduce((n,o)=>n+o.amount_agorot,0))};
 for(const [key,value] of Object.entries(values))$('sum-'+key).textContent=ok?value:'–';
}
function setFilter(filter){
 state.filter=filter;for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
 renderClients();renderOrders();
}
// International digits for wa.me, or '' when the country can't be told from the number.
function whatsappNumber(phone){
 const raw=(phone??'').trim().replace(/\(0\)/g,''),digits=raw.replace(/\D/g,'');
 let number='';
 if(raw.startsWith('+'))number=digits;
 else if(digits.startsWith('00'))number=digits.slice(2);
 else if(/^05\d{8}$/.test(digits))number='972'+digits.slice(1);
 else if(/^9720?5\d{8}$/.test(digits))number=digits;
 number=number.replace(/^9720/,'972');
 return /^[1-9]\d{7,14}$/.test(number)?number:'';
}
function whatsappLink(td,c){
 const number=whatsappNumber(c.phone);if(!number)return;
 const link=document.createElement('a');link.href='https://wa.me/'+number;link.target='_blank';link.rel='noopener noreferrer';
 link.className='status-edit whatsapp-link';link.textContent='וואטסאפ';link.setAttribute('aria-label','וואטסאפ: '+c.display_name);td.append(link);
}
function renderClients(){
 const q=$('client-search').value.trim().toLocaleLowerCase();
 const rows=state.clients.filter(c=>[c.display_name,c.company,c.email].some(v=>(v??'').toLocaleLowerCase().includes(q))&&(!['active','lead'].includes(state.filter)||c.status===state.filter));
 const body=$('clients-body');body.replaceChildren();
 for(const c of rows){const tr=document.createElement('tr');const name=cell(tr,c.display_name);heading(name);avatar(name,c.display_name);detail(name,c.notes);rowButton(name,'עריכה',c.display_name,()=>openEditor('clients',c));whatsappLink(name,c);for(const v of [c.company,c.email,c.phone])cell(tr,v);chip(cell(tr,statuses[c.status]??c.status),c.status);body.append(tr);}
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=5;td.textContent='אין לקוחות להצגה';tr.append(td);body.append(tr);}
}
function renderOrders(){
 const body=$('orders-body');body.replaceChildren();
 const rows=state.orders.filter(o=>state.filter==='open'?isOpen(o):state.filter==='unpaid'?isUnpaid(o):true);
 for(const o of rows){const tr=document.createElement('tr');const title=cell(tr,o.title);heading(title);detail(title,o.description);rowButton(title,'עריכה',o.title,()=>openEditor('orders',o));const edit=document.createElement('button');edit.type='button';edit.className='status-edit';edit.textContent='שינוי סטטוס';edit.setAttribute('aria-label',edit.textContent+': '+o.title);edit.addEventListener('click',()=>openStatusEditor(o));title.append(edit);if(!o.receipt_number&&o.status!=='cancelled'&&o.amount_agorot>0)rowButton(title,'הפקת קבלה',o.title,()=>openReceipt(o));cell(tr,o.client_name);const amount=cell(tr,'');amount.className='amount';const sum=document.createElement('span');sum.textContent=money(o.amount_agorot);amount.append(sum);if(o.paid||o.status!=='cancelled')detail(amount,o.paid?'שולם'+(o.receipt_number?'\nקבלה '+o.receipt_number:''):'לא שולם');const status=cell(tr,statuses[o.status]??o.status);chip(status,o.status);progress(status,o.status);body.append(tr);}
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=4;td.textContent='אין הזמנות להצגה';tr.append(td);body.append(tr);}
}
// The receipt itself is issued by the owner in Kabla; this only prepares the details and records the number.
function copyRow(label,value){
 const row=document.createElement('div'),text=document.createElement('span'),button=document.createElement('button');
 row.className='copy-row';text.dir='auto';text.textContent=value;
 const caption=document.createElement('small');caption.textContent=label;
 button.type='button';button.className='status-edit';button.textContent='העתקה';button.setAttribute('aria-label','העתקה: '+label);
 button.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(value);button.textContent='הועתק';}
  catch{getSelection().selectAllChildren(text);button.textContent='מסומן, Ctrl+C';}
  setTimeout(()=>{button.textContent='העתקה';},2000);
 });
 const block=document.createElement('div');block.append(caption,text);row.append(block,button);return row;
}
function openReceipt(o){
 const form=$('editor-form'),client=state.clients.find(c=>c.id===o.client_id);
 form.dataset.entity='receipt';form.dataset.orderId=o.id;$('editor-error').textContent='';
 $('editor-title').textContent='הפקת קבלה: '+money(o.amount_agorot);
 const info=document.createElement('p');info.textContent='מעתיקים את הפרטים ל-Kabla, מפיקים שם את הקבלה, ואז רושמים כאן את המספר שלה.';
 const link=document.createElement('a');link.href='https://kabla.co.il/documents/new?type=receipt';link.target='_blank';link.rel='noopener noreferrer';link.className='kabla-link';link.textContent='פתיחת קבלה חדשה ב-Kabla';
 const number=field('מספר הקבלה שהופקה *','receipt_number','text',true);number.querySelector('input').maxLength=40;
 $('editor-fields').replaceChildren(info,copyRow('שם הלקוח',o.client_name),...(client?.email?[copyRow('מייל',client.email)]:[]),...(client?.phone?[copyRow('טלפון',client.phone)]:[]),copyRow('תיאור',o.title),copyRow('סכום',String(o.amount_agorot/100)),link,number);
 editorLabels('שמירה וסימון כשולם');$('editor').showModal();
}
function renderAppointments(){
 for(const [target,rows,isHistory] of [
  ['appointments-body',state.appointments,false],['appointments-history-body',state.cancelled,true]
 ]){
  const body=$(target);body.replaceChildren();
  for(const a of rows){
   const tr=document.createElement('tr'),client=cell(tr,a.client_name);heading(client);avatar(client,a.client_name);
   if(isHistory){
    const badge=document.createElement('span');badge.className='appointment-cancelled';badge.textContent='בוטלה';client.append(badge);
   }else{
    const actions=document.createElement('div');actions.className='appointment-actions';
    for(const [label,open] of [['שינוי מועד',openAppointmentEditor],['ביטול פגישה',openAppointmentCancellation]]){
     const button=document.createElement('button');button.type='button';button.className='status-edit';
     button.textContent=label;button.setAttribute('aria-label',label+': '+a.client_name+' '+a.local_date+' '+a.local_time);
     button.addEventListener('click',()=>open(a));actions.append(button);
    }
    client.append(actions);
   }
   const date=cell(tr,a.local_date.split('-').reverse().join('/'));date.dir='ltr';
   const time=cell(tr,a.local_time);time.dir='ltr';body.append(tr);
  }
 }
 $('appointments-history-count').textContent=state.cancelled.length?'('+state.cancelled.length+(state.cancelled.length===50?'+':'')+')':'';
 $('appointments-history-notice').textContent=state.cancelled.length?'':'אין ביטולים להצגה';
}
async function refreshAppointments(){
 const button=$('new-appointment'), line=$('appointments-notice');
 button.disabled=true;line.textContent='טוען פגישות…';
 try{
  const {items,cancelled}=await api('appointments');state.appointments=items;state.cancelled=cancelled;renderAppointments();
  line.textContent=items.length===50?'מוצגות עד 50 פגישות':items.length?'':'אין פגישות להצגה';
  button.disabled=false;
 }catch(e){state.appointments=[];state.cancelled=[];renderAppointments();line.textContent=e.message;}
}
async function api(entity,method='GET',data){
 const res=await fetch('/api/crm/'+entity,{method,credentials:'same-origin',headers:{'accept':'application/json',...(data?{'content-type':'application/json','x-crm':'1'}:{})},...(data?{body:JSON.stringify(data)}:{})});
 if(!res.ok)throw Error(res.status===404?'אין הרשאה או שהמערכת עדיין לא הופעלה':res.status===503?'מסד הנתונים אינו זמין':'הפעולה נכשלה ('+res.status+')');
 return res.json();
}
async function all(entity){
 const items=[];let offset=0;
 do{const page=await api(entity+(offset?'?offset='+offset:''));items.push(...page.items);offset=page.next;}while(offset);
 return items;
}
async function refresh(){
 try{notice('טוען נתונים…');const [clients,orders]=await Promise.all([all('clients'),all('orders')]);state.clients=clients;state.orders=orders;renderClients();renderOrders();renderSummary(true);notice('הנתונים מעודכנים');}
 catch(e){state.clients=[];state.orders=[];renderClients();renderOrders();renderSummary(false);notice(e.message,true);}
}
function field(label,name,type='text',required=false){
 const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.name=name;input.type=type;input.required=required;input.maxLength=name==='notes'?4000:200;wrap.append(input);return wrap;
}
function longField(label,name){
 const wrap=document.createElement('label');wrap.textContent=label;
 const input=document.createElement('textarea');input.name=name;input.maxLength=4000;input.rows=3;wrap.append(input);return wrap;
}
function select(label,name,options){
 const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('select');input.name=name;for(const [value,title] of options){const opt=document.createElement('option');opt.value=value;opt.textContent=title;input.append(opt);}wrap.append(input);return wrap;
}
function editorLabels(submit='שמירה',close='ביטול'){
 $('editor-form').querySelector('[type=submit]').textContent=submit;
 $('cancel').textContent=close;
}
function openStatusEditor(order){
 editorLabels();
 const form=$('editor-form');
 $('editor-title').textContent='שינוי סטטוס: '+order.title;
 form.dataset.entity='order-status';
 form.dataset.orderId=order.id;
 $('editor-error').textContent='';
 const field=select('סטטוס','status',orderStatuses.map(key=>[key,statuses[key]]));
 field.querySelector('select').value=order.status;
 $('editor-fields').replaceChildren(field);
 $('editor').showModal();
}
function openAppointmentCancellation(appointment){
 const form=$('editor-form');
 $('editor-title').textContent='לבטל את הפגישה?';
 $('editor-error').textContent='';
 form.dataset.entity='appointment-cancel';
 form.dataset.appointmentId=appointment.id;
 const summary=document.createElement('p');
 summary.textContent=appointment.client_name+' · '+appointment.local_date.split('-').reverse().join('/')+' · '+appointment.local_time+'. הפגישה תישאר בהיסטוריה ולא יישלחו הודעות.';
 $('editor-fields').replaceChildren(summary);
 editorLabels('ביטול הפגישה','חזרה');
 $('editor').showModal();
}
function openAppointmentEditor(appointment){
 editorLabels();
 const form=$('editor-form');
 $('editor-title').textContent='שינוי מועד: '+appointment.client_name;
 $('editor-error').textContent='';
 form.dataset.entity='appointment-reschedule';
 form.dataset.appointmentId=appointment.id;
 const date=field('תאריך *','local_date','date',true);
 const time=field('שעה (ישראל) *','local_time','time',true);
 date.querySelector('input').value=appointment.local_date;
 time.querySelector('input').value=appointment.local_time;
 $('editor-fields').replaceChildren(date,time);
 $('editor').showModal();
}
function openEditor(entity,record){
 editorLabels();
 $('editor-error').textContent='';
 delete $('editor-form').dataset.orderId;
 delete $('editor-form').dataset.recordId;
 if(record)$('editor-form').dataset.recordId=record.id;
 if(!record&&!state.clients.length&&(entity==='orders'||entity==='appointments')){notice('יש ליצור לקוח קודם',true);return;}
 $('editor-title').textContent=record?'עריכה: '+(record.title??record.display_name):entity==='clients'?'לקוח חדש':entity==='appointments'?'פגישה חדשה':'הזמנה חדשה';
 $('editor-form').dataset.entity=entity;const fields=$('editor-fields');fields.replaceChildren();
 if(entity==='clients'){
  fields.append(field('שם *','display_name','text',true),field('חברה','company'),field('אימייל','email','email'),field('טלפון','phone','tel'),longField('הערות','notes'),select('סטטוס','status',['lead','active',...(record?['archived']:[])].map(key=>[key,statuses[key]])));
 }else if(entity==='appointments'){
  fields.append(select('לקוח','client_id',state.clients.map(c=>[c.id,c.display_name])),field('תאריך *','local_date','date',true),field('שעה (ישראל) *','local_time','time',true));
 }else{
  if(!record)fields.append(select('לקוח','client_id',state.clients.map(c=>[c.id,c.display_name])));
  fields.append(field('כותרת ההזמנה *','title','text',true),longField('תיאור ההזמנה','description'),field('סכום בשקלים','amount_ils','number'),select('סטטוס','status',(record?orderStatuses:orderStatuses.slice(0,4)).map(key=>[key,statuses[key]])));
  const amount=fields.querySelector('[name=amount_ils]');amount.min='0';amount.step='0.01';amount.value='0';
  if(record){const receipt=field('מספר קבלה (מ-Kabla)','receipt_number');receipt.querySelector('input').maxLength=40;fields.append(select('תשלום','paid',[['0','לא שולם'],['1','שולם']]),receipt);}
 }
 if(record){
  const values=entity==='orders'?{...record,amount_ils:record.amount_agorot/100}:record;
  for(const input of fields.querySelectorAll('[name]'))input.value=values[input.name]??'';
 }
 $('editor').showModal();
}
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
 state.tab=button.dataset.tab;history.replaceState(null,'','#'+state.tab);setFilter('');
 for(const b of document.querySelectorAll('[data-tab]')){const selected=b===button;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));}
 $('clients-panel').hidden=state.tab!=='clients';$('orders-panel').hidden=state.tab!=='orders';$('appointments-panel').hidden=state.tab!=='appointments';
 if(state.tab==='appointments')void refreshAppointments();
}));
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
 const filter=state.filter===button.dataset.filter?'':button.dataset.filter;
 document.querySelector('[data-tab='+button.dataset.of+']').click();setFilter(filter);
}));
$('client-search').addEventListener('input',renderClients);
$('new-client').addEventListener('click',()=>openEditor('clients'));
$('new-appointment').addEventListener('click',()=>openEditor('appointments'));
$('new-order').addEventListener('click',()=>openEditor('orders'));
$('cancel').addEventListener('click',()=>$('editor').close());
$('editor-form').addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget;const entity=form.dataset.entity;const data=Object.fromEntries(new FormData(form));$('editor-error').textContent='';
 if(entity==='orders'){const amount=Number(data.amount_ils);if(!Number.isFinite(amount)||amount<0||!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>1e-6){$('editor-error').textContent='סכום לא תקין';return;}data.amount_agorot=Math.round(amount*100);delete data.amount_ils;
  if(form.dataset.recordId){data.paid=data.paid==='1';if(data.receipt_number.trim()&&!data.paid){$('editor-error').textContent='יש מספר קבלה: צריך לסמן את ההזמנה כ"שולם"';return;}}}
 const submit=form.querySelector('[type=submit]');submit.disabled=true;
 try{if(entity==='receipt'){const o=state.orders.find(x=>x.id===form.dataset.orderId);if(!data.receipt_number.trim())throw Error('צריך לרשום את מספר הקבלה');await api('orders','PATCH',{id:o.id,title:o.title,description:o.description,status:o.status,amount_agorot:o.amount_agorot,paid:true,receipt_number:data.receipt_number});}else if(entity==='order-status')await api('orders','PATCH',{id:form.dataset.orderId,status:data.status});else if(entity==='appointment-reschedule')await api('appointments','PATCH',{id:form.dataset.appointmentId,local_date:data.local_date,local_time:data.local_time});else if(entity==='appointment-cancel')await api('appointments','PATCH',{id:form.dataset.appointmentId,status:'cancelled'});else if(form.dataset.recordId)await api(entity,'PATCH',{id:form.dataset.recordId,...data});else await api(entity,'POST',data);$('editor').close();form.reset();if(entity==='appointments'||entity==='appointment-reschedule'||entity==='appointment-cancel')await refreshAppointments();else await refresh();}
 catch(e){$('editor-error').textContent=e.message;}
 finally{submit.disabled=false;}
});
$('logout').addEventListener('click',()=>{fetch('/api/admin/logout',{method:'POST',credentials:'same-origin',headers:{'x-admin':'1'}}).finally(()=>{location.href='/';});});
// The content page links straight to a tab: /gestion/#orders
[...document.querySelectorAll('[data-tab]')].find(b=>'#'+b.dataset.tab===location.hash)?.click();
refresh();
