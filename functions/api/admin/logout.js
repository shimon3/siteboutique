import {SESSION_COOKIE} from '../../_admin_gate.js';

export async function onRequestPost() {
  return new Response(null, {status: 204, headers: {
    'set-cookie': `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    'cache-control': 'no-store'
  }});
}
