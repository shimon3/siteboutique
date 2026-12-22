-- Apply once, after 0004. Additive only.
-- kabla_key / kabla_request / kabla_requested_at record an attempt BEFORE calling Kabla, so that a lost
-- answer can be replayed safely instead of issuing a second official receipt.
ALTER TABLE crm_orders ADD COLUMN kabla_document_id TEXT;
ALTER TABLE crm_orders ADD COLUMN kabla_key TEXT;
ALTER TABLE crm_orders ADD COLUMN kabla_request TEXT;
ALTER TABLE crm_orders ADD COLUMN kabla_requested_at TEXT;
