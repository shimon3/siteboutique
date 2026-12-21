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
