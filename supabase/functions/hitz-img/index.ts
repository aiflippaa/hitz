// Image proxy for the share card. Card CDNs rarely send CORS headers, so the browser canvas can't export a card drawn
// from them. POST { url } -> the image bytes with CORS headers. https only, public hostnames only, images only, 6 MB max.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_BYTES = 6 * 1024 * 1024;
const err = (msg: string, status = 400) => new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Only public https hostnames: no IP literals, localhost or internal names. */
function allowed(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h.endsWith('.local') || h.endsWith('.internal') || h === 'localhost') return null;
  if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return null;
  return u;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return err('POST only.', 405);
  try {
    const { url } = (await req.json()) as { url?: unknown };
    const u = allowed(url);
    if (!u) return err('Bad image URL.');
    const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(12_000), headers: { Accept: 'image/*' } });
    if (!res.ok) return err('Image host returned HTTP ' + res.status + '.', 502);
    const type = res.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) return err('Not an image.', 415);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return err('Image too large.', 413);
    return new Response(buf, { headers: { ...cors, 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e), 500);
  }
});
