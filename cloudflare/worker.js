// Cloudflare Worker relay (free). Telegram posts here; this answers 200 at once and passes the update on to Apps Script.
// Needed because Apps Script answers every POST with a 302 redirect, which Telegram counts as a failed delivery.
//
// Settings > Variables and Secrets:
//   GAS_URL         the Apps Script web app address ending in /exec
//   WEBHOOK_SECRET  the same value as the WEBHOOK_SECRET Script Property (add as a Secret)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.searchParams.get('s') !== env.WEBHOOK_SECRET) {
      return new Response('ok');
    }
    const body = await request.text();
    ctx.waitUntil(
      fetch(env.GAS_URL + '?s=' + encodeURIComponent(env.WEBHOOK_SECRET), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        redirect: 'follow'
      }).catch(() => {})
    );
    return new Response('ok', { status: 200 });
  }
};
