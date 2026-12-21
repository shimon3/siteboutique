// CRM workspace. The server-side middleware MUST authorize all requests.
// Customer data remains in memory for the current view; no browser persistence or embedded secrets.
const $=id=>document.getElementById(id);
const state={clients:[],orders:[],appointments:[],cancelled:[],tab:'clients'};
const statuses={lead:'מתעניין',active:'פעיל',archived:'בארכיון',draft:'טיוטה',quoted:'הצעת מחיר',approved:'אושר',in_progress:'בטיפול',delivered:'נמסר',cancelled:'בוטל'};
const orderStatuses=['draft','quoted','approved','in_progress','delivered','cancelled'];
function notice(message,error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);}
function cell(tr,value){const td=document.createElement('td');td.textContent=value??'—';tr.append(td);return td;}
function renderClients(){
 const q=$('client-search').value.trim().toLocaleLowerCase();
 const rows=state.clients.filter(c=>[c.display_name,c.company,c.email].some(v=>(v??'').toLocaleLowerCase().includes(q)));
 const body=$('clients-body');body.replaceChildren();
 for(const c of rows){const tr=document.createElement('tr');for(const v of [c.display_name,c.company,c.email,c.phone,statuses[c.status]??c.status])cell(tr,v);body.append(tr);}
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=5;td.textContent='אין לקוחות להצגה';tr.append(td);body.append(tr);}
}
function renderOrders(){
 const body=$('orders-body');body.replaceChildren();
 for(const o of state.orders){const tr=document.createElement('tr');const client=state.clients.find(c=>c.id===o.client_id);const title=cell(tr,o.title);const edit=document.createElement('button');edit.type='button';edit.className='status-edit';edit.textContent='שינוי סטטוס';edit.setAttribute('aria-label',edit.textContent+': '+o.title);edit.addEventListener('click',()=>openStatusEditor(o));title.append(edit);for(const v of [client?.display_name??o.client_id,new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS'}).format(o.amount_agorot/100),statuses[o.status]??o.status])cell(tr,v);body.append(tr);}
 if(!state.orders.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=4;td.textContent='אין הזמנות להצגה';tr.append(td);body.append(tr);}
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
async function api(entity,method='GET',data){
 const res=await fetch('/api/crm/'+entity,{method,credentials:'same-origin',headers:{'accept':'application/json',...(data?{'content-type':'application/json','x-crm':'1'}:{})},...(data?{body:JSON.stringify(data)}:{})});
 if(!res.ok)throw Error(res.status===404?'אין הרשאה או שהמערכת עדיין לא הופעלה':res.status===503?'מסד הנתונים אינו זמין':'הפעולה נכשלה ('+res.status+')');
 return res.json();
}
async function refresh(){
 try{notice('טוען נתונים…');const [clients,orders]=await Promise.all([api('clients'),api('orders')]);state.clients=clients.items;state.orders=orders.items;renderClients();renderOrders();notice(clients.items.length===50 || orders.items.length===50?'מוצגות עד 50 רשומות מכל סוג. ייתכן שיש רשומות נוספות.':'הנתונים מעודכנים');}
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
function openEditor(entity){
 editorLabels();
 $('editor-error').textContent='';
 delete $('editor-form').dataset.orderId;
 if(!state.clients.length&&(entity==='orders'||entity==='appointments')){notice('יש ליצור לקוח קודם',true);return;}
 $('editor-title').textContent=entity==='clients'?'לקוח חדש':entity==='appointments'?'פגישה חדשה':'הזמנה חדשה';
 $('editor-form').dataset.entity=entity;const fields=$('editor-fields');fields.replaceChildren();
 if(entity==='clients'){
  fields.append(field('שם *','display_name','text',true),field('חברה','company'),field('אימייל','email','email'),field('טלפון','phone','tel'),longField('הערות','notes'),select('סטטוס','status',[['lead','מתעניין'],['active','פעיל']]));
 }else if(entity==='appointments'){
  fields.append(select('לקוח','client_id',state.clients.map(c=>[c.id,c.display_name])),field('תאריך *','local_date','date',true),field('שעה (ישראל) *','local_time','time',true));
 }else{
  fields.append(select('לקוח','client_id',state.clients.map(c=>[c.id,c.display_name])),field('כותרת ההזמנה *','title','text',true),longField('תיאור ההזמנה','description'),field('סכום בשקלים','amount_ils','number'),select('סטטוס','status',[['draft','טיוטה'],['quoted','הצעת מחיר'],['approved','אושר'],['in_progress','בטיפול']]));
  const amount=fields.querySelector('[name=amount_ils]');amount.min='0';amount.step='0.01';amount.value='0';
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
 if(entity==='orders'){const amount=Number(data.amount_ils);if(!Number.isFinite(amount)||amount<0||!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>1e-6){notice('סכום לא תקין',true);return;}data.amount_agorot=Math.round(amount*100);delete data.amount_ils;}
 const submit=form.querySelector('[type=submit]');submit.disabled=true;
 try{if(entity==='order-status')await api('orders','PATCH',{id:form.dataset.orderId,status:data.status});else if(entity==='appointment-reschedule')await api('appointments','PATCH',{id:form.dataset.appointmentId,local_date:data.local_date,local_time:data.local_time});else if(entity==='appointment-cancel')await api('appointments','PATCH',{id:form.dataset.appointmentId,status:'cancelled'});else await api(entity,'POST',data);$('editor').close();form.reset();if(entity==='appointments'||entity==='appointment-reschedule'||entity==='appointment-cancel')await refreshAppointments();else await refresh();}
 catch(e){$('editor-error').textContent=e.message;}
 finally{submit.disabled=false;}
});
refresh();
