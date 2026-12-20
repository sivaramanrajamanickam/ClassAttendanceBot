// Relay between Telegram and Apps Script.
//
// Apps Script answers every POST with a 302 redirect, which Telegram counts as a
// failed delivery: it retries the same update for ever and queues everything
// behind it. This worker answers Telegram with 200 straight away and passes the
// update on to Apps Script in the background, so the bot replies instantly.
//
// Worker settings (Settings > Variables and Secrets):
//   GAS_URL         plaintext  the Apps Script web app address ending in /exec
//   WEBHOOK_SECRET  secret     the same value as the Apps Script property

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'POST') return new Response('ok', { status: 200 });

    const url = new URL(request.url);
    if (url.searchParams.get('s') !== env.WEBHOOK_SECRET) {
      return new Response('forbidden', { status: 403 });
    }

    const body = await request.text();

    ctx.waitUntil(
      fetch(env.GAS_URL + '?s=' + encodeURIComponent(env.WEBHOOK_SECRET), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        redirect: 'follow'
      }).catch(() => {})
    );

    return new Response('ok', { status: 200 });
  }
};
