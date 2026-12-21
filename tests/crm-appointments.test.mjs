import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {issueSession} from '../functions/_admin_gate.js';
import {handleCrmCollection} from '../functions/_crm_api.mjs';
import {validateAppointment} from '../functions/_crm_validation.mjs';

const secret='test-appointment-cookie-secret-not-for-production';
const id='11111111-1111-4111-8111-111111111111';
const slot={client_id:id,local_date:'2028-02-29',local_time:'09:30'};
test('appointments validate exact fields, leap days and 24-hour times',()=>{
 assert.deepEqual(validateAppointment(slot),{ok:true,value:slot});
 for(const local_date of ['2027-02-29','2026-04-31','0000-01-01','2026-12-21T00:00','2026-3-01'])assert.equal(validateAppointment({...slot,local_date}).ok,false);
 for(const local_time of ['24:00','08:60','9:00','10:00:00'])assert.equal(validateAppointment({...slot,local_time}).ok,false);
 assert.equal(validateAppointment({...slot,notify:true}).ok,false);
});
test('appointment API secures writes and persists across a fresh SQLite connection',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'crm-appointments-')), path=join(dir,'test.sqlite');
 let db=new DatabaseSync(path);
 try{
  for(const file of ['0001_crm.sql','0002_crm_appointments.sql','0002_crm_appointments.sql']){
   db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  }
  db.exec(readFileSync(new URL('../migrations/0003_crm_appointment_cancellations.sql',import.meta.url),'utf8'));
  db.prepare('INSERT INTO crm_clients(id,display_name) VALUES(?,?)').run(id,'לקוח בדיקה');
  const env={ADMIN_COOKIE_SECRET:secret,CRM_DB:{prepare(sql){
   return {bind(...args){const stmt=db.prepare(sql);return {run:()=>stmt.run(...args),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})};}};
  }}};
  const origin='https://preview.example';
  const cookie=(await issueSession(env,'admin-mfa',3600)).split(';')[0];
  const req=(method,body,extra={})=>new Request(origin+'/api/crm/appointments',{
   method,headers:{origin,cookie,'x-crm':'1','content-type':'application/json',...extra},...(body?{body:JSON.stringify(body)}:{})
  });
  const call=(...args)=>handleCrmCollection(req(...args),env,'appointments');
  assert.equal((await call('GET',null,{cookie:''})).status,404);
  assert.equal((await call('POST',slot,{cookie:''})).status,404);
  assert.equal((await call('POST',slot,{origin:'https://other.example'})).status,403);
  assert.equal((await call('POST',slot,{'x-crm':'0'})).status,403);
  assert.equal((await call('POST',{...slot,client_id:'22222222-2222-4222-8222-222222222222'})).status,404);
  assert.equal(db.prepare('SELECT count(*) AS n FROM crm_appointments').get().n,0);
  const response=await call('POST',slot);
  assert.equal(response.status,201);
  const saved=await response.json();
  db.close();db=new DatabaseSync(path);
  const list=await call('GET');
  assert.equal(list.headers.get('cache-control'),'no-store');
  assert.deepEqual((await list.json()).items,[{id:saved.id,...slot,client_name:'לקוח בדיקה'}]);
  const moved={id:saved.id,local_date:'2028-03-01',local_time:'09:00'};
  assert.equal((await call('PATCH',moved,{cookie:''})).status,404);
  assert.equal((await call('PATCH',moved,{origin:'https://other.example'})).status,403);
  assert.equal((await call('PATCH',moved,{'x-crm':'0'})).status,403);
  assert.equal((await call('PATCH',{...moved,client_id:id})).status,400);
  assert.equal((await call('PATCH',{...moved,local_time:'24:00'})).status,400);
  assert.equal((await call('PATCH',{...moved,id:'22222222-2222-4222-8222-222222222222'})).status,404);
  const original=db.prepare('SELECT client_id,created_at FROM crm_appointments WHERE id=?').get(saved.id);
  const patch=await call('PATCH',moved);
  assert.equal(patch.status,200);
  assert.deepEqual(await patch.json(),moved);
  db.close();db=new DatabaseSync(path);
  assert.deepEqual((await (await call('GET')).json()).items,[{...moved,client_id:id,client_name:'לקוח בדיקה'}]);
  assert.deepEqual(db.prepare('SELECT client_id,created_at FROM crm_appointments WHERE id=?').get(saved.id),original);
  const cancellation={id:saved.id,status:'cancelled'};
  assert.equal((await call('PATCH',cancellation,{cookie:''})).status,404);
  assert.equal((await call('PATCH',cancellation,{origin:'https://other.example'})).status,403);
  assert.equal((await call('PATCH',cancellation,{'x-crm':'0'})).status,403);
  assert.equal((await call('PATCH',{...cancellation,local_time:'10:00'})).status,400);
  assert.equal((await call('PATCH',{...cancellation,status:'active'})).status,400);
  assert.equal((await call('PATCH',{...cancellation,id:'22222222-2222-4222-8222-222222222222'})).status,404);
  assert.equal((await call('PATCH',cancellation)).status,200);
  const stamp=db.prepare('SELECT cancelled_at FROM crm_appointments WHERE id=?').get(saved.id).cancelled_at;
  assert.ok(stamp);
  assert.equal((await call('PATCH',cancellation)).status,200);
  assert.equal(db.prepare('SELECT cancelled_at FROM crm_appointments WHERE id=?').get(saved.id).cancelled_at,stamp);
  assert.equal((await call('PATCH',moved)).status,404);
  db.close();db=new DatabaseSync(path);
  const after=await (await call('GET')).json();
  assert.deepEqual(after.items,[]);
  assert.deepEqual(after.cancelled,[{...moved,client_id:id,client_name:'לקוח בדיקה'}]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM crm_appointments').get().n,1);
  assert.throws(()=>db.prepare('DELETE FROM crm_clients WHERE id=?').run(id),/FOREIGN KEY/);
 }finally{db.close();rmSync(dir,{force:true,recursive:true});}
});
