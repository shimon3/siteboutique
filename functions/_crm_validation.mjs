// Pure, dependency-free input validation for the upcoming authenticated CRM API.
// Do not import this module from public browser code.
const text = (value, max) => {
 if (typeof value !== 'string') return null;
 const normalized = value.trim();
 return normalized && normalized.length <= max ? normalized : null;
};
const optional = (value, max) => {
 if (value == null || value === '') return null;
 return text(value, max);
};
export function validateClient(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input)) return {ok:false,error:'invalid_body'};
 const display_name = text(input.display_name, 200);
 if (!display_name) return {ok:false,error:'invalid_display_name'};
 const company = optional(input.company, 200);
 const email = optional(input.email, 254);
 const phone = optional(input.phone, 40);
 const notes = optional(input.notes, 4000);
 if ([company,email,phone,notes].some((v,i)=>v===null && [input.company,input.email,input.phone,input.notes][i] != null && [input.company,input.email,input.phone,input.notes][i] !== '')) return {ok:false,error:'invalid_field'};
 if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {ok:false,error:'invalid_email'};
 const status = input.status ?? 'lead';
 if (!['lead','active','archived'].includes(status)) return {ok:false,error:'invalid_status'};
 return {ok:true,value:{display_name,company,email,phone,notes,status}};
}
const orderStatuses = ['draft','quoted','approved','in_progress','delivered','cancelled'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function validateOrderStatus(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input) ||
     Object.keys(input).length !== 2 || !Object.hasOwn(input,'id') || !Object.hasOwn(input,'status')) return {ok:false,error:'invalid_body'};
 if (typeof input.id !== 'string' || !uuid.test(input.id)) return {ok:false,error:'invalid_order_id'};
 if (!orderStatuses.includes(input.status)) return {ok:false,error:'invalid_status'};
 return {ok:true,value:{id:input.id,status:input.status}};
}
export function validateOrder(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input)) return {ok:false,error:'invalid_body'};
 const client_id = text(input.client_id, 64);
 const title = text(input.title, 200);
 const description = optional(input.description, 4000);
 const status = input.status ?? 'draft';
 const amount = input.amount_agorot ?? 0;
 if (!client_id || !uuid.test(client_id)) return {ok:false,error:'invalid_client_id'};
 if (!title) return {ok:false,error:'invalid_title'};
 if (description===null && input.description != null && input.description !== '') return {ok:false,error:'invalid_description'};
 if (!orderStatuses.includes(status)) return {ok:false,error:'invalid_status'};
 if (!Number.isSafeInteger(amount) || amount<0) return {ok:false,error:'invalid_amount'};
 return {ok:true,value:{client_id,title,description,status,amount_agorot:amount}};
}

// Full edits replace every editable field, so the exact set of keys is required:
// a missing field must never silently erase stored data.
const exactKeys=(input,keys)=>!!input && typeof input==='object' && !Array.isArray(input) &&
 Object.keys(input).length===keys.length && keys.every(key=>Object.hasOwn(input,key));
export function validateClientEdit(input) {
 if (!exactKeys(input,['id','display_name','company','email','phone','notes','status'])) return {ok:false,error:'invalid_body'};
 if (typeof input.id!=='string' || !uuid.test(input.id)) return {ok:false,error:'invalid_client_id'};
 if (typeof input.status!=='string') return {ok:false,error:'invalid_status'};
 const checked=validateClient(input);
 return checked.ok ? {ok:true,value:{id:input.id,...checked.value}} : checked;
}
// The client of an existing order cannot be changed.
export function validateOrderEdit(input) {
 if (!exactKeys(input,['id','title','description','status','amount_agorot','paid','receipt_number'])) return {ok:false,error:'invalid_body'};
 if (typeof input.id!=='string' || !uuid.test(input.id)) return {ok:false,error:'invalid_order_id'};
 if (typeof input.status!=='string') return {ok:false,error:'invalid_status'};
 if (typeof input.amount_agorot!=='number') return {ok:false,error:'invalid_amount'};
 if (typeof input.paid!=='boolean') return {ok:false,error:'invalid_paid'};
 const receipt_number=optional(input.receipt_number,40);
 if (receipt_number===null && input.receipt_number!=null && input.receipt_number!=='') return {ok:false,error:'invalid_receipt_number'};
 // A receipt only exists once the client has paid.
 if (receipt_number && !input.paid) return {ok:false,error:'receipt_requires_payment'};
 const checked=validateOrder({...input,client_id:input.id});
 if (!checked.ok) return checked;
 const {title,description,status,amount_agorot}=checked.value;
 return {ok:true,value:{id:input.id,title,description,status,amount_agorot,paid:input.paid?1:0,receipt_number}};
}

function validateAppointmentSlot(local_date,local_time) {
 if (typeof local_date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(local_date) || local_date<'0001-01-01') return {ok:false,error:'invalid_date'};
 const date=new Date(local_date+'T00:00:00Z');
 if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==local_date) return {ok:false,error:'invalid_date'};
 if (typeof local_time!=='string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(local_time)) return {ok:false,error:'invalid_time'};
 return {ok:true,value:{local_date,local_time}};
}

export function validateAppointment(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input) ||
     Object.keys(input).length!==3 ||
     !['client_id','local_date','local_time'].every(key=>Object.hasOwn(input,key))) return {ok:false,error:'invalid_body'};
 const {client_id,local_date,local_time}=input;
 if (typeof client_id!=='string' || !uuid.test(client_id)) return {ok:false,error:'invalid_client_id'};
 const slot=validateAppointmentSlot(local_date,local_time);
 return slot.ok ? {ok:true,value:{client_id,...slot.value}} : slot;
}

export function validateAppointmentReschedule(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input) ||
     Object.keys(input).length!==3 ||
     !['id','local_date','local_time'].every(key=>Object.hasOwn(input,key))) return {ok:false,error:'invalid_body'};
 const {id,local_date,local_time}=input;
 if (typeof id!=='string' || !uuid.test(id)) return {ok:false,error:'invalid_appointment_id'};
 const slot=validateAppointmentSlot(local_date,local_time);
 return slot.ok ? {ok:true,value:{id,...slot.value}} : slot;
}

export function validateAppointmentCancellation(input) {
 if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).length!==2 ||
     !Object.hasOwn(input,'id') || !Object.hasOwn(input,'status') || input.status!=='cancelled')
  return {ok:false,error:'invalid_body'};
 if (typeof input.id!=='string' || !uuid.test(input.id)) return {ok:false,error:'invalid_appointment_id'};
 return {ok:true,value:{id:input.id}};
}
