// GET: connection status. POST {action:'issue'|'send', ...}: official receipts. Owner only.
import {readSession} from '../../_admin_gate.js';
import {sameSite} from '../../_auth.js';
import {kablaStatus, issueReceipt, sendReceipt} from '../../_kabla.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}});
export async function onRequest({request, env}) {
  // Defense in depth: the middleware already checks the session.
  const session = await readSession(request, env);
  if (!session || session.who !== 'admin-mfa') return json({error: 'not_found'}, 404);
  if (!env.CRM_DB) return json({error: 'unavailable'}, 503);
  try {
    if (request.method === 'GET') return json(await kablaStatus(env));
    if (request.method !== 'POST') return json({error: 'method_not_allowed'}, 405);
    if (request.headers.get('origin') !== new URL(request.url).origin || !sameSite(request) || request.headers.get('x-crm') !== '1' ||
        request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({error: 'forbidden'}, 403);
    const input = await request.json().catch(() => null);
    const run = input?.action === 'issue' ? issueReceipt : input?.action === 'send' ? sendReceipt : null;
    if (!run) return json({error: 'invalid_body'}, 400);
    const {status, body} = await run(env, input);
    return json(body, status);
  } catch { return json({error: 'internal_error'}, 500); }
}
