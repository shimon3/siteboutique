import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const schema = readFileSync(new URL('../migrations/0001_crm.sql', import.meta.url), 'utf8');
test('CRM schema contains both relational entities', () => {
 assert.match(schema, /CREATE TABLE IF NOT EXISTS crm_clients/i);
 assert.match(schema, /CREATE TABLE IF NOT EXISTS crm_orders/i);
 assert.match(schema, /REFERENCES crm_clients\(id\) ON DELETE RESTRICT/i);
});
test('orders store nonnegative money in agorot', () => {
 assert.match(schema, /amount_agorot INTEGER NOT NULL DEFAULT 0 CHECK\(amount_agorot >= 0\)/i);
});
test('schema does not alter CMS or analytics tables', () => {
 assert.doesNotMatch(schema, /(?:DROP|ALTER)\s+TABLE/i);
 assert.doesNotMatch(schema, /SUIVI_TRAFFIC|CONTENT/i);
});
