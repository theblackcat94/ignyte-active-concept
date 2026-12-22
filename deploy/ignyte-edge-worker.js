// Cloudflare routes: ignyteactive.com/*, www.ignyteactive.com/*,
// dev.ignyteactive.com/*. Keep maintenance.ignyteactive.com DNS-only.
const LIVE = 'https://ignyteactive.com';
const BACKUP = 'https://maintenance.ignyteactive.com/';
const FALLBACK = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>IGNYTE is temporarily unavailable</title><body style="background:#0b1020;color:white;font:20px Arial;padding:10vw"><h1>We'll be back soon.</h1><p>Our store is temporarily unavailable. Please try again shortly.</p><a style="color:#ff4533" href="mailto:support@ignyteactive.com">Contact support</a></body></html>`;

function maintenanceHeaders() {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': '300',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Ignyte-Maintenance': 'edge',
  };
}

function navigates(request) {
  return (request.method === 'GET' || request.method === 'HEAD') &&
    (request.headers.get('Accept') || '').includes('text/html');
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname === 'dev.ignyteactive.com') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Development endpoint retired', { status: 410, headers: { 'Cache-Control': 'no-store' } });
      }
      return Response.redirect(`${LIVE}${url.pathname}${url.search}`, 301);
    }
    if (url.hostname === 'www.ignyteactive.com') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Use ignyteactive.com', { status: 308, headers: { Location: `${LIVE}${url.pathname}${url.search}` } });
      }
      return Response.redirect(`${LIVE}${url.pathname}${url.search}`, 301);
    }

    let origin;
    try {
      origin = await fetch(request, { redirect: 'manual' });
      if (origin.status < 500) return origin;
    } catch { /* Origin network failures use the independent page. */ }

    // Preserve error semantics for webhooks, APIs and assets. Stripe must retry.
    if (!navigates(request)) {
      return origin ?? new Response('Store temporarily unavailable', {
        status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' },
      });
    }
    try {
      const backup = await fetch(BACKUP, { headers: { Accept: 'text/html' }, redirect: 'error' });
      if (backup.ok) return new Response(request.method === 'HEAD' ? null : backup.body, {
        status: 503, headers: maintenanceHeaders(),
      });
    } catch { /* The inline page also works if the backup host is unreachable. */ }
    return new Response(request.method === 'HEAD' ? null : FALLBACK, {
      status: 503, headers: maintenanceHeaders(),
    });
  },
};
