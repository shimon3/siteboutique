-- Apply first to the isolated Preview CRM database, not production.
CREATE TABLE IF NOT EXISTS crm_appointments (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES crm_clients(id) ON DELETE RESTRICT,
 local_date TEXT NOT NULL CHECK(local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 local_time TEXT NOT NULL CHECK(local_time GLOB '[0-2][0-9]:[0-5][0-9]' AND local_time <= '23:59'),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_crm_appointments_slot ON crm_appointments(local_date,local_time,id);
CREATE INDEX IF NOT EXISTS idx_crm_appointments_client ON crm_appointments(client_id);
