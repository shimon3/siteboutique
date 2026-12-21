import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const middleware = readFileSync(new URL('../functions/_middleware.js', import.meta.url), 'utf8');

test('CRM UI and API are reserved', () => {
 assert.match(middleware, /const CRM_RESERVED = \['\/gestion', '\/api\/crm'\]/);
});
test('CRM reservation is checked before dispatching static assets or handlers', () => {
 const gate = middleware.indexOf('if (underPrefix(path, CRM_RESERVED)) return notFound(request, env);');
 const adminGate = middleware.indexOf('if (underPrefix(path, HIDDEN))');
 const next = middleware.indexOf('await context.next()');
 assert.ok(gate > 0 && adminGate > gate && next > gate);
});
test('CMS admin routes are still independently protected', () => {
 assert.match(middleware, /const HIDDEN = \['\/admin', '\/api\/admin'\]/);
 assert.match(middleware, /session\.who !== 'admin-mfa'/);
});
