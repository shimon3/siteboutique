// Photo publique de la page d'accueil (envoyée depuis l'admin).
export async function onRequestGet({env}) {
  if (!env.CONTENT) return new Response('Not found', {status: 404});
  const {value, metadata} = await env.CONTENT.getWithMetadata('photo', 'arrayBuffer');
  if (!value) return new Response('Not found', {status: 404, headers: {'cache-control': 'no-cache'}});
  return new Response(value, {headers: {
    'content-type': (metadata && metadata.type) || 'image/jpeg',
    'cache-control': 'public, max-age=300',
    'x-content-type-options': 'nosniff'
  }});
}
