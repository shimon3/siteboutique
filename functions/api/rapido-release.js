// Display metadata only. Never an update authorization or installer verification.
const API = 'https://api.github.com/repos/shimon3/rapido/releases/latest';
const RELEASES = 'https://github.com/shimon3/rapido/releases';
const STABLE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function stableVersion(release) {
  if (!release || release.draft !== false || release.prerelease !== false ||
      !release.published_at || typeof release.tag_name !== 'string' ||
      release.tag_name.length > 33 || !STABLE_TAG.test(release.tag_name) ||
      release.html_url !== RELEASES + '/tag/' + release.tag_name ||
      !Array.isArray(release.assets)) return null;
  const version = release.tag_name.slice(1);
  const names = ['Rapido-Setup-' + version + '.exe', 'Rapido-' + version + '-portable.zip'];
  for (const name of names) {
    if (!release.assets.some(a => a && a.name === name && a.state === 'uploaded' &&
        Number.isSafeInteger(a.size) && a.size > 0 &&
        a.browser_download_url === RELEASES + '/download/' + release.tag_name + '/' + name)) return null;
  }
  return version;
}

function json(body, status=200, cacheControl='public, max-age=900') {
  return new Response(JSON.stringify(body), {status, headers:{
    'Content-Type':'application/json; charset=utf-8', 'Cache-Control':cacheControl,
    'X-Content-Type-Options':'nosniff'
  }});
}

export async function onRequest(context) {
  if (context.request.method !== 'GET') return new Response('Method Not Allowed', {
    status:405, headers:{Allow:'GET','Cache-Control':'no-store'}
  });
  // Cache only known-good public metadata; ignore incoming query strings and cookies.
  const key = new Request(new URL('/api/rapido-release', context.request.url));
  const cache = globalThis.caches?.default;
  if (cache) {
    try { const hit = await cache.match(key); if (hit) return hit; } catch {}
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(API, {
      headers:{Accept:'application/vnd.github+json','User-Agent':'ShmuelDigital-Rapido-release'},
      redirect:'error', signal:controller.signal
    });
    if (!response.ok) throw new Error('GitHub release unavailable');
    const version = stableVersion(await response.json());
    if (!version) throw new Error('Invalid or non-stable release');
    const result = json({version});
    if (cache) {
      try { context.waitUntil(cache.put(key,result.clone()).catch(()=>{})); } catch {}
    }
    return result;
  } catch {
    return json({error:'Version unavailable'},503,'no-store');
  } finally {
    clearTimeout(timer);
  }
}
