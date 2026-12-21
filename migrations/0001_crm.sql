-- Shmuel Digital CRM - schema for a dedicated Cloudflare D1 database.
-- Apply only to an isolated development database after review.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS crm_clients (
 id TEXT PRIMARY KEY,
 display_name TEXT NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 200),
 email TEXT,
 phone TEXT,
 company TEXT,
 notes TEXT,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('lead','active','archived')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS crm_orders (
 id TEXT PRIMARY KEY,
 client_id TEXT NOT NULL REFERENCES crm_clients(id) ON DELETE RESTRICT,
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 description TEXT,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','quoted','approved','in_progress','delivered','cancelled')),
 amount_agorot INTEGER NOT NULL DEFAULT 0 CHECK(amount_agorot >= 0),
 currency TEXT NOT NULL DEFAULT 'ILS' CHECK(currency = 'ILS'),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_crm_clients_status ON crm_clients(status);
CREATE INDEX IF NOT EXISTS idx_crm_orders_client ON crm_orders(client_id);
CREATE INDEX IF NOT EXISTS idx_crm_orders_status ON crm_orders(status);
