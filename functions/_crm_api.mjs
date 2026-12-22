import {validateClient, validateClientEdit, validateOrder, validateOrderEdit, validateOrderStatus, validateAppointment, validateAppointmentReschedule, validateAppointmentCancellation} from './_crm_validation.mjs';

const json = (body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const validWriteOrigin = request => request.headers.get('origin') === new URL(request.url).origin;
export async function handleCrmCollection(request,env,entity) {
 // Defense in depth: middleware must authorize the session before calling this handler.
 // Direct calls to a Pages Function must also be independently authorized.
 if (!['clients','orders','appointments'].includes(entity)) return json({error:'not_found'},404);
 if (!env.CRM_DB || !env.ADMIN_COOKIE_SECRET) return json({error:'unavailable'},503);
 if (!['GET','POST'].includes(request.method) && request.method!=='PATCH') return json({error:'method_not_allowed'},405);
 const {readSession} = await import('./_admin_gate.js');
 const {sameSite} = await import('./_auth.js');
 const session = await readSession(request,env);
 if (!session || session.who!=='admin-mfa') return json({error:'not_found'},404);
 if (request.method!=='GET' && (!validWriteOrigin(request) || !sameSite(request) || request.headers.get('x-crm')!=='1' || request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json')) return json({error:'forbidden'},403);
 try {
  if (request.method==='GET') {
   const limit=50;
   if(entity==='appointments'){
    const sql='SELECT a.id,a.client_id,c.display_name AS client_name,a.local_date,a.local_time FROM crm_appointments a JOIN crm_clients c ON c.id=a.client_id';
    const [active,history]=await Promise.all([
     env.CRM_DB.prepare(sql+' WHERE a.cancelled_at IS NULL ORDER BY a.local_date DESC,a.local_time,a.id LIMIT ?').bind(limit).all(),
     env.CRM_DB.prepare(sql+' WHERE a.cancelled_at IS NOT NULL ORDER BY a.cancelled_at DESC,a.id LIMIT ?').bind(limit).all()
    ]);
    return json({items:active.results??[],cancelled:history.results??[]});
   }
   // Paged list: `next` is the offset of the following page and is present only when more rows exist.
   const page=200;
   const rawOffset=new URL(request.url).searchParams.get('offset')??'0';
   if (!/^\d{1,7}$/.test(rawOffset)) return json({error:'invalid_offset'},400);
   const offset=Number(rawOffset);
   const query=entity==='clients'
    ? 'SELECT id,display_name,email,phone,company,notes,status,created_at,updated_at FROM crm_clients ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?'
    : 'SELECT o.id,o.client_id,c.display_name AS client_name,o.title,o.description,o.status,o.amount_agorot,o.currency,o.paid,o.receipt_number,(o.kabla_document_id IS NOT NULL) AS kabla,(o.kabla_key IS NOT NULL AND o.receipt_number IS NULL) AS receipt_pending,o.created_at,o.updated_at FROM crm_orders o JOIN crm_clients c ON c.id=o.client_id ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?';
   const rows=(await env.CRM_DB.prepare(query).bind(page+1,offset).all()).results??[];
   return json(rows.length>page?{items:rows.slice(0,page),next:offset+page}:{items:rows});
  }
  const raw=await request.text();
  if (raw.length>16000) return json({error:'payload_too_large'},413);
  let input;
  try {input=JSON.parse(raw);}catch{return json({error:'invalid_json'},400);}
  if (request.method==='PATCH' && entity==='appointments') {
   if (input && Object.hasOwn(input,'status')) {
    const validated=validateAppointmentCancellation(input);
    if (!validated.ok) return json({error:validated.error},400);
    const cancelled=await env.CRM_DB.prepare("UPDATE crm_appointments SET cancelled_at=COALESCE(cancelled_at,datetime('now')) WHERE id=? RETURNING id").bind(validated.value.id).first();
    return cancelled ? json({id:cancelled.id,status:'cancelled'}) : json({error:'appointment_not_found'},404);
   }
   const validated=validateAppointmentReschedule(input);
   if (!validated.ok) return json({error:validated.error},400);
   const {id,local_date,local_time}=validated.value;
   const updated=await env.CRM_DB.prepare('UPDATE crm_appointments SET local_date=?,local_time=? WHERE id=? AND cancelled_at IS NULL RETURNING id,local_date,local_time').bind(local_date,local_time,id).first();
   return updated ? json(updated) : json({error:'appointment_not_found'},404);
  }
  if (request.method==='PATCH' && entity==='clients') {
   const validated=validateClientEdit(input);
   if (!validated.ok) return json({error:validated.error},400);
   const {id,display_name,email,phone,company,notes,status}=validated.value;
   const updated=await env.CRM_DB.prepare("UPDATE crm_clients SET display_name=?,email=?,phone=?,company=?,notes=?,status=?,updated_at=datetime('now') WHERE id=? RETURNING id").bind(display_name,email,phone,company,notes,status,id).first();
   return updated ? json({id:updated.id}) : json({error:'client_not_found'},404);
  }
  if (request.method==='PATCH' && input && typeof input==='object' && Object.hasOwn(input,'title')) {
   const validated=validateOrderEdit(input);
   if (!validated.ok) return json({error:validated.error},400);
   const {id,title,description,status,amount_agorot,paid,receipt_number}=validated.value;
   const updated=await env.CRM_DB.prepare("UPDATE crm_orders SET title=?,description=?,status=?,amount_agorot=?,paid=?,receipt_number=?,updated_at=datetime('now') WHERE id=? AND (kabla_document_id IS NULL OR (amount_agorot=? AND paid=? AND receipt_number IS ?)) AND (kabla_key IS NULL OR amount_agorot=?) RETURNING id").bind(title,description,status,amount_agorot,paid,receipt_number,id,amount_agorot,paid,receipt_number,amount_agorot).first();
   if (updated) return json({id:updated.id});
   // An official receipt was issued (or may have been): its amount and number can no longer be changed here.
   const exists=await env.CRM_DB.prepare('SELECT id FROM crm_orders WHERE id=?').bind(id).first();
   return exists ? json({error:'receipt_locked'},409) : json({error:'order_not_found'},404);
  }
  if (request.method==='PATCH') {
   const validated=validateOrderStatus(input);
   if (!validated.ok) return json({error:validated.error},400);
   const {id,status}=validated.value;
   const updated=await env.CRM_DB.prepare("UPDATE crm_orders SET status=?, updated_at=datetime('now') WHERE id=? RETURNING id,status").bind(status,id).first();
   return updated ? json(updated) : json({error:'order_not_found'},404);
  }
  const validated=entity==='clients'?validateClient(input):entity==='appointments'?validateAppointment(input):validateOrder(input);
  if (!validated.ok) return json({error:validated.error},400);
  const id=crypto.randomUUID();
  const v=validated.value;
  if (entity==='clients') {
   await env.CRM_DB.prepare('INSERT INTO crm_clients(id,display_name,email,phone,company,notes,status) VALUES(?,?,?,?,?,?,?)').bind(id,v.display_name,v.email,v.phone,v.company,v.notes,v.status).run();
  } else {
   const found=await env.CRM_DB.prepare('SELECT id FROM crm_clients WHERE id=?').bind(v.client_id).first();
   if (!found) return json({error:'client_not_found'},404);
   if (entity==='appointments') {
    await env.CRM_DB.prepare('INSERT INTO crm_appointments(id,client_id,local_date,local_time) VALUES(?,?,?,?)').bind(id,v.client_id,v.local_date,v.local_time).run();
   } else await env.CRM_DB.prepare('INSERT INTO crm_orders(id,client_id,title,description,status,amount_agorot) VALUES(?,?,?,?,?,?)').bind(id,v.client_id,v.title,v.description,v.status,v.amount_agorot).run();
  }
  return json({id},201);
 } catch {
  // Do not disclose D1 details or customer information.
  return json({error:'internal_error'},500);
 }
}
