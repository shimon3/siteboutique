import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const middleware = readFileSync(new URL('../functions/_middleware.js', import.meta.url), 'utf8');
test('CRM UI and API routes are reserved', () => {
 assert.match(middleware, /const CRM_RESERVED = \['\/gestion', '\/api\/crm'\]/);
});
test('CRM requires database binding and MFA session before dispatch', () => {
 const gate=middleware.indexOf('if (underPrefix(path, CRM_RESERVED)) {');
 const binding=middleware.indexOf('if (!env.CRM_DB) return notFound(request, env);',gate);
 const session=middleware.indexOf("session.who !== 'admin-mfa'",gate);
 const next=middleware.indexOf('await context.next()',gate);
 assert.ok(gate>0 && binding>gate && session>binding && next>session);
});
test('CRM mutations require custom header and same-site request',()=>{
 assert.match(middleware,/request\.headers\.get\('x-crm'\) !== '1' \|\| !sameSite\(request\)/);
});
test('CMS admin routes remain independently protected', () => {
 assert.match(middleware,/const HIDDEN = \['\/admin', '\/api\/admin'\]/);
 assert.match(middleware,/session\.who !== 'admin-mfa'/);
});
