// CRM workspace. The server-side middleware MUST authorize all requests.
// Customer data remains in memory for the current view; no browser persistence or embedded secrets.
const $=id=>document.getElementById(id);
const state={clients:[],orders:[],appointments:[],cancelled:[],tab:'clients'};
const statuses={lead:'מתעניין',active:'פעיל',archived:'בארכיון',draft:'טיוטה',quoted:'הצעת מחיר',approved:'אושר',in_progress:'בטיפול',delivered:'נמסר',cancelled:'בוטל'};
const orderStatuses=['draft','quoted','approved','in_progress','delivered','cancelled'];
function notice(message,error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);}
function cell(tr,value){const td=document.createElement('td');td.textContent=value??'—';tr.append(td);return td;}
const money=agorot=>new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS',trailingZeroDisplay:'stripIfInteger'}).format(agorot/100);
function detail(td,value){if(!value)return;const line=document.createElement('p');line.className='detail';line.dir='auto';line.textContent=value;td.append(line);}
function rowButton(td,label,name,open){const button=document.createElement('button');button.type='button';button.className='status-edit';button.textContent=label;button.setAttribute('aria-label',label+': '+name);button.addEventListener('click',open);td.append(button);}
function renderClients(){
 const q=$('client-search').value.trim().toLocaleLowerCase();
 const rows=state.clients.filter(c=>[c.display_name,c.company,c.email].some(v=>(v??'').toLocaleLowerCase().includes(q)));
 const body=$('clients-body');body.replaceChildren();
 for(const c of rows){const tr=document.createElement('tr');const name=cell(tr,c.display_name);detail(name,c.notes);rowButton(name,'עריכה',c.display_name,()=>openEditor('clients',c));for(const v of [c.company,c.email,c.phone,statuses[c.status]??c.status])cell(tr,v);body.append(tr);}
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=5;td.textContent='אין לקוחות להצגה';tr.append(td);body.append(tr);}
}
function renderOrders(){
 const body=$('orders-body');body.replaceChildren();
 for(const o of state.orders){const tr=document.createElement('tr');const title=cell(tr,o.title);detail(title,o.description);rowButton(title,'עריכה',o.title,()=>openEditor('orders',o));const edit=document.createElement('button');edit.type='button';edit.className='status-edit';edit.textContent='שינוי סטטוס';edit.setAttribute('aria-label',edit.textContent+': '+o.title);edit.addEventListener('click',()=>openStatusEditor(o));title.append(edit);receiptButton(title,o);cell(tr,o.client_name);const amount=cell(tr,'');amount.className='amount';const sum=document.createElement('span');sum.textContent=money(o.amount_agorot);amount.append(sum);if(o.paid||o.status!=='cancelled')detail(amount,o.paid?'שולם'+(o.receipt_number?'\nקבלה '+o.receipt_number:''):'לא שולם');cell(tr,statuses[o.status]??o.status);body.append(tr);}
 if(!state.orders.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=4;td.textContent='אין הזמנות להצגה';tr.append(td);body.append(tr);}
}
const usable=()=>state.kabla?.ok===true;
function receiptButton(td,o){
 if(!usable())return;
 if(o.kabla)return rowButton(td,'שליחת הקבלה במייל',o.title,()=>openReceipt(o,'send'));
 if(o.receipt_number||o.status==='cancelled'||!(o.amount_agorot>0))return;
 rowButton(td,o.receipt_pending?'בדיקה חוזרת של הקבלה':'הפקת קבלה',o.title,()=>openReceipt(o,'issue'));
}
function openReceipt(o,action){
 const form=$('editor-form'),client=state.clients.find(c=>c.id===o.client_id),fields=$('editor-fields');
 form.dataset.entity='receipt-'+action;form.dataset.orderId=o.id;form.dataset.amount=o.amount_agorot;$('editor-error').textContent='';
 const info=document.createElement('p'),email=field(action==='send'?'מייל *':'מייל לשליחת הקבלה (לא חובה)','email','email',action==='send');
 email.querySelector('input').value=client?.email??'';email.querySelector('input').dir='ltr';
 if(action==='send'){
  $('editor-title').textContent='שליחת קבלה '+o.receipt_number;info.textContent='הקבלה תישלח מ-Kabla לכתובת הזאת.';
  fields.replaceChildren(info,email);editorLabels('שליחה');
 }else if(o.receipt_pending){
  $('editor-title').textContent='בדיקה חוזרת: '+o.title;info.textContent='הבקשה הקודמת לא קיבלה תשובה. נשלח אותה שוב בדיוק כמו שהיא, בלי ליצור קבלה כפולה.';
  fields.replaceChildren(info,email);editorLabels('בדיקה חוזרת');
 }else{
  $('editor-title').textContent='הפקת קבלה: '+money(o.amount_agorot);
  info.textContent=(state.kabla.sandbox?'מצב ניסיון: הקבלה לא תהיה אמיתית. ':'הקבלה היא מסמך רשמי: אי אפשר למחוק אותה, רק לבטל במסמך נוסף. ')+'עבור: '+o.title;
  const name=field('שם הלקוח על הקבלה *','name','text',true);name.querySelector('input').value=o.client_name;
  fields.replaceChildren(info,name,select('איך שולם?','method',[['bit','ביט'],['transfer','העברה בנקאית']]),email);editorLabels('הפקת קבלה');
 }
 $('editor').showModal();
}
async function submitReceipt(form,data){
 const issue=form.dataset.entity==='receipt-issue';
 const r=await api('kabla','POST',{action:issue?'issue':'send',order_id:form.dataset.orderId,amount_agorot:Number(form.dataset.amount),...data});
 $('editor').close();form.reset();await refresh();
 if(!issue)return notice('הקבלה נשלחה במייל');
 notice('הופקה קבלה '+r.number+(r.sent===true?' ונשלחה במייל':r.sent===false?', אבל המייל לא נשלח. אפשר לשלוח שוב מההזמנה.':'')+(r.mismatch?' שים לב: הסכום ב-Kabla שונה, צריך לבדוק שם.':''),r.sent===false||r.mismatch);
}
async function refreshKabla(){
 const line=$('kabla-status');
 try{const k=state.kabla=await api('kabla');
  line.textContent=!k.configured?'':k.ok?'Kabla מחוברת'+(k.name?': '+k.name:'')+(k.sandbox?' (מצב ניסיון)':''):errors[k.error]??'Kabla לא זמינה כרגע';
 }catch{state.kabla=null;line.textContent='';}
 renderOrders();
}
function renderAppointments(){
 for(const [target,rows,isHistory] of [
  ['appointments-body',state.appointments,false],['appointments-history-body',state.cancelled,true]
 ]){
  const body=$(target);body.replaceChildren();
  for(const a of rows){
   const tr=document.createElement('tr'),client=cell(tr,a.client_name);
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
const errors={
 receipt_locked:'הופקה קבלה להזמנה הזאת: אי אפשר לשנות סכום, תשלום או מספר קבלה',receipt_exists:'כבר יש קבלה להזמנה הזאת. צריך לרענן את הדף.',
 receipt_check_manually:'לא ידוע אם הקבלה הופקה, ועבר יותר מדי זמן לניסיון חוזר. צריך לבדוק ב-Kabla ולרשום את המספר בעריכת ההזמנה.',
 receipt_unknown:'לא התקבלה תשובה מ-Kabla. אפשר ללחוץ שוב על הכפתור: לא תיווצר קבלה כפולה.',receipt_in_progress:'הקבלה כבר בהפקה. צריך לרענן את הדף.',
 amount_changed:'הסכום השתנה. צריך לרענן את הדף ולבדוק.',amount_missing:'צריך להזין סכום בהזמנה',order_cancelled:'ההזמנה בוטלה',
 invalid_email:'כתובת המייל לא תקינה',mail_failed:'שליחת המייל נכשלה. אפשר לנסות שוב.',
 kabla_missing:'Kabla עוד לא מחוברת',kabla_subscription:'Kabla דורשת מנוי בתשלום לחיבור',kabla_key:'המפתח של Kabla לא תקין',kabla_scope:'למפתח של Kabla חסרה הרשאה',
 kabla_limit:'הגעת למגבלה של Kabla. אפשר לנסות מאוחר יותר.',kabla_refused:'Kabla סירבה לנתונים. לא הופקה קבלה.',kabla_unavailable:'Kabla לא זמינה כרגע'
};
async function api(entity,method='GET',data){
 const res=await fetch('/api/crm/'+entity,{method,credentials:'same-origin',headers:{'accept':'application/json',...(data?{'content-type':'application/json','x-crm':'1'}:{})},...(data?{body:JSON.stringify(data)}:{})});
 if(!res.ok){const known=errors[(await res.clone().json().catch(()=>null))?.error];if(known)throw Error(known);}
 if(!res.ok)throw Error(res.status===404?'אין הרשאה או שהמערכת עדיין לא הופעלה':res.status===503?'מסד הנתונים אינו זמין':'הפעולה נכשלה ('+res.status+')');
 return res.json();
}
async function all(entity){
 const items=[];let offset=0;
 do{const page=await api(entity+(offset?'?offset='+offset:''));items.push(...page.items);offset=page.next;}while(offset);
 return items;
}
async function refresh(){
 try{notice('טוען נתונים…');const [clients,orders]=await Promise.all([all('clients'),all('orders')]);state.clients=clients;state.orders=orders;renderClients();renderOrders();notice('הנתונים מעודכנים');}
 catch(e){state.clients=[];state.orders=[];renderClients();renderOrders();notice(e.message,true);}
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
 state.tab=button.dataset.tab;
 for(const b of document.querySelectorAll('[data-tab]')){const selected=b===button;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));}
 $('clients-panel').hidden=state.tab!=='clients';$('orders-panel').hidden=state.tab!=='orders';$('appointments-panel').hidden=state.tab!=='appointments';
 if(state.tab==='appointments')void refreshAppointments();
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
 try{if(entity.startsWith('receipt-'))await submitReceipt(form,data);else if(entity==='order-status')await api('orders','PATCH',{id:form.dataset.orderId,status:data.status});else if(entity==='appointment-reschedule')await api('appointments','PATCH',{id:form.dataset.appointmentId,local_date:data.local_date,local_time:data.local_time});else if(entity==='appointment-cancel')await api('appointments','PATCH',{id:form.dataset.appointmentId,status:'cancelled'});else if(form.dataset.recordId)await api(entity,'PATCH',{id:form.dataset.recordId,...data});else await api(entity,'POST',data);if(entity.startsWith('receipt-'))return;$('editor').close();form.reset();if(entity==='appointments'||entity==='appointment-reschedule'||entity==='appointment-cancel')await refreshAppointments();else await refresh();}
 catch(e){$('editor-error').textContent=e.message;}
 finally{submit.disabled=false;}
});
refresh();
refreshKabla();
