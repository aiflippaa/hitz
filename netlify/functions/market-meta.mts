// hitz.rip/m/<rip>: the real app, with per-market Open Graph / Twitter tags injected into <head>.
// X, iMessage and Discord read those tags; people get the normal app (the router then renders the market).
// Title, description and the PNG come from the hitz-og edge function, one source of truth with the /s/ share page.
// Needs hitz.rip's Netlify site to serve /index.html as a static file (it does: it is the Vite build output).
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
    const res = await fetch(`${OG}?id=${id}&format=json`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? ((await res.json()) as Meta) : fallback;
  } catch {
    return fallback;
  }
}

/** Drops the site-wide title / description / og / twitter / canonical tags so the market's own are the only ones. */
function stripMeta(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<meta\s+(?:property="og:|name="twitter:)[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '');
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const origin = url.origin;
  // /m/<id>
  const id = url.pathname.split('/').filter(Boolean)[1] ?? '';

  const [meta, shell] = await Promise.all([
    ID_RE.test(id) ? loadMeta(id) : Promise.resolve(fallback),
    fetch(`${origin}/index.html`, { signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null),
  ]);

  const pageUrl = `${origin}/m/${id}`;
  const image = `${OG}?id=${id}&s=${encodeURIComponent(meta.state)}`;
  const title = esc(meta.title);
  const description = esc(meta.description);
  const tags = `
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${esc(pageUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="HITZ" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${esc(pageUrl)}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${esc(image)}" />
  `;

  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=30' };

  if (shell && /<\/head>/i.test(shell)) {
    return new Response(stripMeta(shell).replace(/<\/head>/i, `${tags}</head>`), { headers });
  }

  // The static shell could not be read: still unfurl, and send people to the /market/ route, which the SPA fallback serves.
  const target = `${origin}/market/${id}`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />${tags}<meta http-equiv="refresh" content="0;url=${esc(target)}" /><script>location.replace(${JSON.stringify(target)});</script></head><body style="background:#0A0B0F;color:#F5F6F8;font:16px system-ui"><p style="padding:24px">Opening HITZ… <a style="color:#2EE59D" href="${esc(target)}">Tap here if nothing happens.</a></p></body></html>`,
    { headers },
  );
};

// A custom path wins over the SPA fallback in _redirects. /m/:id/overlay and /m/:id/result fall through to the app as-is.
export const config = { path: '/m/:id' };
