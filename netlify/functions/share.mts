// Link-preview page for a market: https://hitz.rip/s/<rip>
// Crawlers (iMessage, X, Discord, Telegram) read the Open Graph tags below; people are sent on to /market/<rip> at once.
// The title, description and PNG all come from the hitz-og edge function, so there is one source of truth.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://tjegtfszilpdmyyvcmgz.supabase.co';
const OG = `${SUPABASE_URL}/functions/v1/hitz-og`;
const ID_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface Meta {
  state: string;
  title: string;
  description: string;
}

const fallback: Meta = {
  state: 'unknown',
  title: 'HITZ — Did he hit? Bet it.',
  description: 'Live prediction markets on trading-card pack rips. Bet HIT or BRICK before the pack is opened. Test USDC on Solana devnet.',
};

async function loadMeta(id: string): Promise<Meta> {
  try {
    const res = await fetch(`${OG}?id=${id}&format=json`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return fallback;
    return (await res.json()) as Meta;
  } catch {
    return fallback;
  }
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const origin = url.origin;
  // /s/<id>
  const id = url.pathname.split('/').filter(Boolean)[1] ?? '';

  if (!ID_RE.test(id)) {
    return new Response(null, { status: 302, headers: { Location: `${origin}/` } });
  }

  const meta = await loadMeta(id);
  const marketUrl = `${origin}/m/${id}`;
  const shareUrl = `${origin}/s/${id}`;
  // The state is part of the image URL, so when a market goes live -> settled, X and iMessage see a new image URL.
  const image = `${OG}?id=${id}&s=${encodeURIComponent(meta.state)}`;
  const title = esc(meta.title);
  const description = esc(meta.description);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${esc(marketUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="HITZ" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${esc(shareUrl)}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${esc(image)}" />
    <meta http-equiv="refresh" content="0;url=${esc(marketUrl)}" />
    <style>html,body{margin:0;background:#0A0B0F;color:#F5F6F8;font:16px/1.5 system-ui,sans-serif}p{padding:24px}a{color:#2EE59D}</style>
    <script>location.replace(${JSON.stringify(marketUrl)});</script>
  </head>
  <body>
    <p>Opening the market on HITZ. <a href="${esc(marketUrl)}">Tap here if nothing happens.</a></p>
  </body>
</html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    },
  });
};

// A custom path is matched before the SPA fallback in _redirects, so /s/<id> reaches this function.
export const config = { path: '/s/:id' };
