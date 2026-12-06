// HITZ usernames. A username is claimed by signing a free off-chain message in the wallet (no transaction).
//   claim   { wallet, username, message, signature } -> unique, 3-15 chars [A-Za-z0-9_], basic profanity filter
//   lookup  { wallets: string[] }                    -> { names: { [wallet]: username } }
//   resolve { username }                             -> { wallet, username } (case-insensitive)
// hitz_profiles has RLS on with no policies: reads and writes only happen here (service role).
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';
import nacl from 'npm:tweetnacl@1.0.3';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};

const RESERVED = ['admin', 'hitz', 'support', 'moderator', 'mod', 'official', 'staff', 'system', 'null', 'undefined', 'solana', 'collectorcrypt'];
const BAD = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'fag', 'rape', 'nazi', 'hitler', 'whore', 'slut', 'pussy', 'penis', 'vagina', 'asshole', 'retard', 'kike', 'spic', 'chink', 'porn'];
/** Basic filter: lowercase, undo common leetspeak, drop underscores, then look for blocked fragments. */
function clean(name: string): string | null {
  const flat = name.toLowerCase().replace(/[0o]/g, 'o').replace(/[1!l]/g, 'i').replace(/3/g, 'e').replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/7/g, 't').replace(/_/g, '');
  const flat2 = name.toLowerCase().replace(/_/g, '');
  if (BAD.some((w) => flat.includes(w) || flat2.includes(w))) return 'That name is not allowed. Pick another.';
  if (RESERVED.includes(name.toLowerCase())) return 'That name is reserved.';
  return null;
}

function verify(wallet: string, message: string, signature: string): boolean {
  try {
    const ts = Number(/\nts: (\d+)$/.exec(message)?.[1]);
    if (!ts || Math.abs(Date.now() - ts) > 10 * 60_000) return false;
    const sig = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, bs58.decode(wallet));
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('POST only.', 405);
  try {
    const p = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    if (p.action === 'lookup') {
      const wallets = Array.isArray(p.wallets) ? p.wallets.filter(isPubkey).slice(0, 200) : [];
      if (!wallets.length) return json({ ok: true, names: {} });
      const { data } = await sb.from('hitz_profiles').select('wallet,username').in('wallet', wallets);
      return json({ ok: true, names: Object.fromEntries((data ?? []).map((r: { wallet: string; username: string }) => [r.wallet, r.username])) });
    }

    if (p.action === 'resolve') {
      if (typeof p.username !== 'string') return fail('Missing username.');
      const { data } = await sb.from('hitz_profiles').select('wallet,username').eq('username_lower', p.username.toLowerCase()).maybeSingle();
      return json({ ok: true, ...(data ? { wallet: data.wallet, username: data.username } : {}) });
    }

    if (p.action === 'claim') {
      const { wallet, username, message, signature } = p;
      if (!isPubkey(wallet) || typeof username !== 'string' || typeof message !== 'string' || typeof signature !== 'string') return fail('Missing fields.');
      if (!/^[A-Za-z0-9_]{3,15}$/.test(username)) return fail('Use 3 to 15 letters, numbers or underscores.');
      const bad = clean(username);
      if (bad) return fail(bad);
      if (message !== `HITZ username\nwallet: ${wallet}\nusername: ${username}\nts: ${/\nts: (\d+)$/.exec(message)?.[1]}` || !verify(wallet, message, signature)) {
        return fail('Signature check failed. Sign the free message again.', 401);
      }
      const { data: taken } = await sb.from('hitz_profiles').select('wallet').eq('username_lower', username.toLowerCase()).maybeSingle();
      if (taken && taken.wallet !== wallet) return fail('That username is taken.', 409, { code: 'TAKEN' });
      const { error } = await sb.from('hitz_profiles').upsert({ wallet, username, username_lower: username.toLowerCase() }, { onConflict: 'wallet' });
      if (error) return fail(/duplicate|unique/i.test(error.message) ? 'That username is taken.' : error.message, /duplicate|unique/i.test(error.message) ? 409 : 500);
      return json({ ok: true, wallet, username });
    }
    return fail('Unknown action.');
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 500);
  }
});
