// Links the owner's Telegram chat to the site. Protected by the admin middleware (MFA session, x-admin header).
import {json} from '../../_content.js';
import {CHAT_KEY, CODE_KEY, hasBot, telegram} from '../../_telegram.mjs';

export async function onRequestGet({env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  return json({bot: hasBot(env), linked: !!await env.CONTENT.get(CHAT_KEY)});
}

export async function onRequestPost({request, env}) {
  if (!env.CONTENT) return json({error: 'kv_missing'}, 503);
  if (!hasBot(env)) return json({error: 'no_token'}, 409);
  const {action} = await request.json().catch(() => null) || {};

  if (action === 'start') {
    const me = await telegram(env, 'getMe');
    if (!me || !me.username) return json({error: 'bad_token'}, 502);
    // One-time code: only the person who opened this admin can link a chat, even if someone else finds the bot.
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    await env.CONTENT.put(CODE_KEY, code, {expirationTtl: 900});
    return json({url: `https://t.me/${me.username}?start=${code}`});
  }
  if (action === 'check') {
    const code = await env.CONTENT.get(CODE_KEY);
    if (!code) return json({error: 'expired'}, 410);
    const updates = await telegram(env, 'getUpdates', {limit: 100, allowed_updates: ['message']});
    if (!updates) return json({error: 'telegram'}, 502);
    const hit = updates.map(u => u.message).find(m => m && m.chat && m.chat.type === 'private' && m.text === '/start ' + code);
    if (!hit) return json({linked: false});
    if (!await telegram(env, 'sendMessage', {chat_id: hit.chat.id, text: 'C’est relié. Tu recevras ici chaque demande envoyée depuis shmueldigital.com.'})) return json({error: 'telegram'}, 502);
    await env.CONTENT.put(CHAT_KEY, String(hit.chat.id));
    await env.CONTENT.delete(CODE_KEY);
    return json({linked: true});
  }
  if (action === 'test') {
    const chat = await env.CONTENT.get(CHAT_KEY);
    const sent = chat && await telegram(env, 'sendMessage', {chat_id: chat, text: 'Message de test : les alertes de shmueldigital.com fonctionnent.'});
    return sent ? json({ok: true}) : json({error: 'telegram'}, 502);
  }
  if (action === 'unlink') {
    await env.CONTENT.delete(CHAT_KEY);
    return json({linked: false});
  }
  return json({error: 'bad_request'}, 400);
}
