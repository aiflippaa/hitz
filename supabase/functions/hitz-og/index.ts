// Per-market link previews.
//   GET ?id=<rip pubkey>                -> 1200x630 PNG (card, result, pool size) for og:image
//   GET ?id=<rip pubkey>&format=json    -> { state, title, description } used by the Netlify share page (/s/:id)
// Public read-only: it reads the same public tables the app reads, with the anon key. Deployed with verify_jwt off so
// crawlers (iMessage, X) can fetch it without an Authorization header.
import { ImageResponse } from 'https://deno.land/x/og_edge@0.0.2/mod.ts';
import React from 'https://esm.sh/react@18.2.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const ID_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const h = React.createElement;

const COLORS = {
  bg: '#0A0B0F',
  surface: '#14161C',
  hairline: '#2A2D36',
  fg: '#F5F6F8',
  muted: '#9AA0AC',
  hit: '#2EE59D',
  brick: '#FF4D5E',
  chase: '#FFC24B',
};

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };

type State = 'live' | 'locked' | 'hit' | 'brick' | 'refund' | 'unknown';

interface Summary {
  state: State;
  headline: string;
  detail: string;
  title: string;
  description: string;
  cardName: string;
  cardGrade: string;
  cardImage: string | null;
  pool: number;
  ripper: string;
  pack: string;
}

async function rest<T>(path: string): Promise<T[]> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? ((await res.json()) as T[]) : [];
  } catch {
    return [];
  }
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const fullName = (name: string, grade?: string | null) => (grade && !name.toLowerCase().includes(grade.toLowerCase()) ? `${name} ${grade}` : name);

const generic: Summary = {
  state: 'unknown',
  headline: 'HITZ',
  detail: 'Did he hit? Bet it.',
  title: 'HITZ — Did he hit? Bet it.',
  description: 'Live prediction markets on trading-card pack rips. Bet HIT or BRICK before the pack is opened. Test USDC on Solana devnet.',
  cardName: '',
  cardGrade: '',
  cardImage: null,
  pool: 0,
  ripper: '',
  pack: '',
};

async function summarize(id: string): Promise<Summary> {
  const [rips, settled, bets] = await Promise.all([
    rest<{ ripper: string; pack_name: string; status: string; hit: boolean | null; chase: boolean | null }>(
      `rips?rip=eq.${id}&select=ripper,pack_name,status,hit,chase&limit=1`,
    ),
    rest<{ ripper: string; pack_label: string | null; pack_name: string | null; card_name: string; card_image: string | null; card_grade: string | null; hit: boolean; chase: boolean }>(
      `settled_rips?session_id=eq.${id}&select=ripper,pack_label,pack_name,card_name,card_image,card_grade,hit,chase&limit=1`,
    ),
    rest<{ kind: string; side: string; amount: number }>(`bets?rip=eq.${id}&select=kind,side,amount&limit=2000`),
  ]);
  const rip = rips[0];
  const done = settled[0];
  if (!rip && !done) return generic;

  const walletAddr = rip?.ripper ?? done!.ripper;
  const profile = await rest<{ username: string | null }>(`hitz_profiles?wallet=eq.${walletAddr}&select=username&limit=1`);
  const ripper = profile[0]?.username ? `@${profile[0].username}` : short(walletAddr);
  const pack = rip?.pack_name ?? done?.pack_name ?? done?.pack_label ?? 'a pack';

  const pool = bets.reduce((s, b) => s + Number(b.amount), 0);
  const sideSum = (side: string) => bets.filter((b) => b.kind === 'HIT_BRICK' && b.side === side).reduce((s, b) => s + Number(b.amount), 0);
  const hitPool = sideSum('HIT');
  const brickPool = sideSum('BRICK');
  const oneSided = hitPool > 0 !== brickPool > 0;

  const base = { cardName: '', cardGrade: '', cardImage: null as string | null, pool, ripper, pack };
  const poolText = pool > 0 ? `${usd(pool)} pooled` : 'No bets yet';
  const disclaimer = 'Test USDC on Solana devnet.';

  if (rip?.status === 'VOID') {
    return {
      ...base,
      state: 'refund',
      headline: 'REFUNDED',
      detail: 'Expired before it settled. Every bet is refunded.',
      title: `Refunded: ${ripper}'s ${pack} rip | HITZ`,
      description: `The market expired before it settled and every bet was refunded. ${disclaimer}`,
    };
  }

  const isSettled = !!done || rip?.status === 'SETTLED';
  if (isSettled) {
    const name = done ? fullName(done.card_name, done.card_grade) : 'the pulled card';
    const card = { cardName: name, cardGrade: done?.card_grade ?? '', cardImage: done?.card_image ?? null };
    if (oneSided) {
      return {
        ...base,
        ...card,
        state: 'refund',
        headline: 'REFUNDED',
        detail: 'Nobody took the other side.',
        title: `Refunded: ${name} | HITZ`,
        description: `${ripper}'s ${pack} rip. Nobody took the other side, so every bet was refunded. ${disclaimer}`,
      };
    }
    const hit = done ? done.hit : !!rip?.hit;
    const chase = done ? done.chase : !!rip?.chase;
    return {
      ...base,
      ...card,
      state: hit ? 'hit' : 'brick',
      headline: hit ? 'HIT' : 'BRICK',
      detail: chase ? 'CHASE hit too' : 'Settled from the real pull',
      title: `${hit ? 'HIT' : 'BRICK'}: ${name} | HITZ`,
      description: `${ripper}'s ${pack} rip. ${poolText}${chase ? ', CHASE hit' : ''}. Settled onchain from the real pull. ${disclaimer}`,
    };
  }

  if (rip?.status === 'LOCKED') {
    return {
      ...base,
      state: 'locked',
      headline: 'LOCKED',
      detail: 'Bets closed. The pack is being ripped.',
      title: `Locked: ${ripper} is ripping ${pack} | HITZ`,
      description: `Bets are closed and the rip is next. ${poolText}. ${disclaimer}`,
    };
  }

  return {
    ...base,
    state: 'live',
    headline: 'LIVE',
    detail: 'Bet HIT or BRICK before the pack opens',
    title: `Live: bet on ${ripper}'s ${pack} rip | HITZ`,
    description: `Did he hit? Bet HIT or BRICK before the pack is opened. ${poolText} so far. ${disclaimer}`,
  };
}

/** Card art as a data URI so one slow or broken image host can't fail the whole render. PNG/JPEG only. */
async function cardDataUri(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const res = await fetch(u, { signal: AbortSignal.timeout(4000), headers: { Accept: 'image/png,image/jpeg' } });
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!res.ok || !['image/png', 'image/jpeg'].includes(type)) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 1_500_000) return null;
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return `data:${type};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

const accentFor = (s: State) => (s === 'hit' ? COLORS.hit : s === 'brick' ? COLORS.brick : s === 'live' ? COLORS.hit : s === 'locked' || s === 'refund' ? COLORS.chase : COLORS.fg);

function render(s: Summary, image: string | null) {
  const accent = accentFor(s.state);
  const hasCard = s.state !== 'unknown';
  const nameSize = s.cardName.length > 60 ? 34 : s.cardName.length > 34 ? 42 : 52;
  const cardName = s.cardName.length > 90 ? `${s.cardName.slice(0, 88)}…` : s.cardName;

  const cardFace = image
    ? h('img', { src: image, width: 330, height: 506, style: { width: 330, height: 506, objectFit: 'contain' } })
    : h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 330, height: 506, padding: 28, background: COLORS.surface } },
        h('div', { style: { display: 'flex', fontSize: 34, fontWeight: 700, color: COLORS.fg, lineHeight: 1.15 } }, s.cardName || 'Pack rip'),
        h('div', { style: { display: 'flex', fontSize: 88, fontWeight: 800, color: COLORS.muted } }, s.cardGrade ? (s.cardGrade.split(' ').pop() ?? '') : ''),
      );

  const left = hasCard
    ? h(
        'div',
        {
          style: {
            display: 'flex',
            width: 346,
            height: 522,
            borderRadius: 24,
            border: `3px solid ${accent}`,
            background: COLORS.bg,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          },
        },
        cardFace,
      )
    : null;

  const meta = [s.pool > 0 ? `${usd(s.pool)} pooled` : null, s.ripper || null].filter(Boolean).join('  ·  ');

  const right = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center', marginLeft: hasCard ? 56 : 0 } },
    h('div', { style: { display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: 4, color: COLORS.muted } }, 'HITZ  ·  DID HE HIT? BET IT.'),
    h('div', { style: { display: 'flex', fontSize: s.headline.length > 6 ? 130 : 190, fontWeight: 800, lineHeight: 1, marginTop: 8, color: accent } }, s.headline),
    cardName ? h('div', { style: { display: 'flex', fontSize: nameSize, fontWeight: 700, lineHeight: 1.15, marginTop: 14, color: COLORS.fg } }, cardName) : null,
    h('div', { style: { display: 'flex', fontSize: 30, marginTop: 14, color: COLORS.muted } }, s.detail),
    meta ? h('div', { style: { display: 'flex', fontSize: 32, fontWeight: 700, marginTop: 26, color: COLORS.fg } }, meta) : null,
    s.pack ? h('div', { style: { display: 'flex', fontSize: 26, marginTop: 8, color: COLORS.muted } }, s.pack) : null,
  );

  return h(
    'div',
    { style: { display: 'flex', width: '100%', height: '100%', background: COLORS.bg, padding: 54, alignItems: 'center', position: 'relative', fontFamily: 'sans-serif' } },
    left,
    right,
    h('div', { style: { display: 'flex', position: 'absolute', right: 54, bottom: 34, fontSize: 30, fontWeight: 800, color: COLORS.fg } }, 'hitz.rip'),
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return new Response('GET only.', { status: 405, headers: cors });
  const url = new URL(req.url);
  const id = url.searchParams.get('id') ?? '';
  const summary = ID_RE.test(id) ? await summarize(id) : generic;
  // Final states never change, so they cache for a day; open and locked ones refresh quickly.
  const final = summary.state === 'hit' || summary.state === 'brick' || summary.state === 'refund';

  if (url.searchParams.get('format') === 'json') {
    return new Response(
      JSON.stringify({ state: summary.state, title: summary.title, description: summary.description }),
      { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': final ? 'public, max-age=3600' : 'public, max-age=30' } },
    );
  }

  try {
    const image = await cardDataUri(summary.cardImage);
    return new ImageResponse(render(summary, image), {
      width: 1200,
      height: 630,
      headers: { ...cors, 'Cache-Control': final ? 'public, max-age=86400' : 'public, max-age=60' },
    });
  } catch (e) {
    // A card image that satori can't decode must not leave the preview blank: draw it again without the art.
    try {
      return new ImageResponse(render(summary, null), { width: 1200, height: 630, headers: { ...cors, 'Cache-Control': 'public, max-age=60' } });
    } catch {
      return new Response(e instanceof Error ? e.message : 'Could not render the preview.', { status: 500, headers: cors });
    }
  }
});
