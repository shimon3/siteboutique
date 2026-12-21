-- Apply once, after 0002, to the verified CRM Preview database only.
ALTER TABLE crm_appointments ADD COLUMN cancelled_at TEXT;
