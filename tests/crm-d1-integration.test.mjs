import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Runs only against a throwaway local SQLite database. Never uses Cloudflare credentials.
const schema=readFileSync(new URL('../migrations/0001_crm.sql',import.meta.url),'utf8');
const python=process.env.PYTHON_BIN || 'python3';
const check=spawnSync(python,['--version'],{encoding:'utf8'});
test('isolated D1-compatible SQLite schema enforces relationships and constraints',()=>{
 assert.equal(check.status,0,'python3 with sqlite3 is required to run this integration test');
 const directory=mkdtempSync(join(tmpdir(),'crm-d1-test-'));
 try{
  const script=`import sqlite3,sys
db=sqlite3.connect(sys.argv[1])
db.execute("PRAGMA foreign_keys=ON")
db.executescript(sys.stdin.read())
db.execute("INSERT INTO crm_clients(id,display_name,status) VALUES(?,?,?)",("11111111-1111-4111-8111-111111111111","Test Client","lead"))
db.execute("INSERT INTO crm_orders(id,client_id,title,amount_agorot) VALUES(?,?,?,?)",("22222222-2222-4222-8222-222222222222","11111111-1111-4111-8111-111111111111","Test Order",1234))
assert db.execute("SELECT amount_agorot FROM crm_orders").fetchone()[0]==1234
update="UPDATE crm_orders SET status=?, updated_at=datetime('now') WHERE id=? RETURNING id,status"
row=db.execute(update,("delivered","22222222-2222-4222-8222-222222222222")).fetchone()
assert row==("22222222-2222-4222-8222-222222222222","delivered")
db.commit()
db.close()
db=sqlite3.connect(sys.argv[1])
db.execute("PRAGMA foreign_keys=ON")
assert db.execute("SELECT status,title,amount_agorot FROM crm_orders").fetchone()==("delivered","Test Order",1234)
assert db.execute(update,("approved","missing")).fetchone() is None
def reject(query,args):
 try:
  db.execute(query,args)
 except sqlite3.IntegrityError:
  return
 raise AssertionError("constraint not enforced")
reject("INSERT INTO crm_orders(id,client_id,title) VALUES(?,?,?)",("3","missing","Invalid"))
reject("INSERT INTO crm_orders(id,client_id,title,amount_agorot) VALUES(?,?,?,?)",("4","11111111-1111-4111-8111-111111111111","Invalid",-1))
reject("UPDATE crm_clients SET status=? WHERE id=?",("invalid","11111111-1111-4111-8111-111111111111"))
reject("DELETE FROM crm_clients WHERE id=?",("11111111-1111-4111-8111-111111111111",))
print("CRM_SQLITE_INTEGRATION_OK")
`;
  const result=spawnSync(python,['-c',script,join(directory,'test.sqlite')],{input:schema,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/CRM_SQLITE_INTEGRATION_OK/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
