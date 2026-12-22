// Telegram alerts for new contact requests.
// TELEGRAM_BOT_TOKEN is a Cloudflare secret. The owner's chat id is stored in KV once linked from the admin.
// Without both, everything here stays silent.
export const CHAT_KEY = 'telegram_chat';
export const CODE_KEY = 'telegram_code';

export const hasBot = env => /^\d{5,20}:[\w-]{30,60}$/.test(String(env.TELEGRAM_BOT_TOKEN || '').trim());

// Never let a Telegram error out of here: its URL contains the token.
export async function telegram(env, method, body = {}) {
  if (!hasBot(env)) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${String(env.TELEGRAM_BOT_TOKEN).trim()}/${method}`, {
      method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body), signal: AbortSignal.timeout(8000)});
    const j = await r.json();
    return j && j.ok ? j.result : null;
  } catch { return null; }
}

// Israeli local numbers become international so that wa.me works; anything else yields no link.
export function whatsappLink(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^0\d{8,9}$/.test(digits)) return 'https://wa.me/972' + digits.slice(1);
  if (/^972\d{8,9}$/.test(digits)) return 'https://wa.me/' + digits;
  return '';
}

export async function notifyLead(env, lead, origin) {
  if (!hasBot(env) || !env.CONTENT) return false;
  const chat = await env.CONTENT.get(CHAT_KEY);
  if (!chat) return false;
  const wa = whatsappLink(lead.phone);
  // Plain text on purpose (no parse_mode): the visitor's words cannot inject formatting or hidden links.
  const text = ['Nouvelle demande sur le site', '', lead.display_name, lead.phone, lead.email, '', String(lead.message).slice(0, 1500), '',
    wa && 'WhatsApp : ' + wa, 'Gestion : ' + origin + '/gestion/'].filter(v => v != null && v !== false && v !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
  return !!await telegram(env, 'sendMessage', {chat_id: chat, text, link_preview_options: {is_disabled: true}});
}
