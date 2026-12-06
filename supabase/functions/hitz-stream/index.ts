// Stream link per market.
//   get { rips: string[] }                                   -> { streams: { [rip]: url } }
//   set { rip, url | null, wallet, message, signature }      -> saves (or removes, url null) the link
// Only the market's creator can set it: the onchain ripper of a manual market, or the human creator of an auto-rip market.
// They prove it by signing a free off-chain message (no transaction). Nothing here touches the program or any funds.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';
import nacl from 'npm:tweetnacl@1.0.3';

const PROGRAM_ID = 'Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa';
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const MAX_URL = 500;
const MAX_AGE_MS = 10 * 60_000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};

function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > MAX_URL) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Must match src/lib/streams.ts streamMessage(). */
const streamMessage = (rip: string, url: string, ts: number) => `HITZ stream link\nrip: ${rip}\nurl: ${url || 'none'}\nts: ${ts}`;

async function sha8(s: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 8);
}

/** Onchain ripper of a HITZ Rip account, or null if the address is not one. */
async function onchainRipper(address: string): Promise<string | null> {
  const res = await fetch(DEVNET_RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding: 'base64', commitment: 'confirmed' }] }),
  });
  const acc = (await res.json())?.result?.value as { owner: string; data: [string, string] } | null;
  if (!acc || acc.owner !== PROGRAM_ID) return null;
  const data = Uint8Array.from(atob(acc.data[0]), (c) => c.charCodeAt(0));
  const disc = await sha8('account:Rip');
  if (data.length < 48 || !disc.every((b, i) => data[i] === b)) return null;
  // discriminator (8) + id (8), then the ripper pubkey (32)
  return bs58.encode(data.slice(16, 48));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only.' }, 405);
  try {
    const p = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    if (p.action === 'get') {
      const rips = Array.isArray(p.rips) ? p.rips.filter(isPubkey).slice(0, 200) : [];
      if (!rips.length) return json({ ok: true, streams: {} });
      const { data } = await sb.from('market_streams').select('rip,url').in('rip', rips);
      return json({ ok: true, streams: Object.fromEntries((data ?? []).map((r: { rip: string; url: string }) => [r.rip, r.url])) });
    }

    if (p.action === 'set') {
      const { rip, wallet, message, signature } = p;
      const remove = p.url === null || p.url === '';
      const url = remove ? '' : cleanUrl(p.url);
      if (!isPubkey(rip) || !isPubkey(wallet)) return json({ ok: false, error: 'Bad market or wallet.' }, 400);
      if (url === null) return json({ ok: false, error: 'Use a full https:// link, up to 500 characters.' }, 400);
      if (typeof message !== 'string' || typeof signature !== 'string') return json({ ok: false, error: 'Missing wallet signature.' }, 401);

      const ts = Number(/\nts: (\d+)$/.exec(message)?.[1]);
      if (!ts || Math.abs(Date.now() - ts) > MAX_AGE_MS) return json({ ok: false, error: 'The signature expired. Try again.' }, 401);
      if (message !== streamMessage(rip, url, ts)) return json({ ok: false, error: 'The signed message does not match this link.' }, 401);
      let sigOk = false;
      try {
        const sig = Uint8Array.from(atob(signature), (ch) => ch.charCodeAt(0));
        sigOk = nacl.sign.detached.verify(new TextEncoder().encode(message), sig, bs58.decode(wallet));
      } catch {
        sigOk = false;
      }
      if (!sigOk) return json({ ok: false, error: 'Wallet signature check failed.' }, 401);

      // Creator check: the human creator of an auto-rip market, otherwise the onchain ripper.
      const { data: auto } = await sb.from('auto_markets').select('creator').eq('rip', rip).maybeSingle();
      const owner = auto?.creator ?? (await onchainRipper(rip));
      if (!owner) return json({ ok: false, error: 'Market not found.' }, 404);
      if (owner !== wallet) return json({ ok: false, error: 'Only the creator of this market can set its stream link.' }, 403);

      if (remove) {
        const { error } = await sb.from('market_streams').delete().eq('rip', rip);
        if (error) return json({ ok: false, error: error.message }, 500);
        return json({ ok: true, url: null });
      }
      const { error } = await sb.from('market_streams').upsert({ rip, url, creator: wallet, updated_at: new Date().toISOString() }, { onConflict: 'rip' });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, url });
    }

    return json({ ok: false, error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
