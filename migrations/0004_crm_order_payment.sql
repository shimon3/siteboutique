-- Apply once, after 0003. Additive only: existing orders become "not paid" and keep all their data.
ALTER TABLE crm_orders ADD COLUMN paid INTEGER NOT NULL DEFAULT 0 CHECK(paid IN (0,1));
ALTER TABLE crm_orders ADD COLUMN receipt_number TEXT;
