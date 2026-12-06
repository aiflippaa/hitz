/**
 * Maps deployed-program accounts (+ the settled_rips record) into the RipSession shape every screen uses.
 * No simulated data lives here: rips come from create_rip, results from resolve_rip.
 */
import { utils } from '@coral-xyz/anchor';
import { HITZ_CONFIG } from './config';
import { accentPokemon, usd } from './format';
import { getMachine, humanizeCode } from './machines';
import type { ConfigAccount, MarketAccount, RipAccount } from './chain';
import type { SettledRipRow } from './social';
import type { AutoMeta, BetEvent, LobbyStats, Pack, Ripper, RipResult, RipSession } from './types';

/**
 * A pack is a Collector Crypt packType ("pokemon_50"), stored onchain as the rip's pack_name, plus the price.
 * Name, category and art come from the live GET /api/machines list. Rips created before packTypes were stored
 * hold a memo slug ("cc", "comic") instead; those show the price only.
 */
export function buildPack(code: string, price: number): Pack {
  const m = getMachine(code);
  const priced = usd(price, price % 1 !== 0);
  return {
    id: code,
    // Full machine name from /api/machines (e.g. "Bronze Pokémon Gacha Pack"), never the short code.
    name: accentPokemon(m?.name ?? (code.includes('_') ? humanizeCode(code) : priced)),
    line: accentPokemon(m?.category ?? 'Collector Crypt'),
    price,
    tier: 'classic',
    category: m?.category,
    image: m?.thumb ?? m?.image,
    imageNobg: m?.imageNobg,
  };
}

/** An OPEN market this long past its timer is STALE (the program has no refund path for unlocked markets). */
export const STALE_AFTER_MS = 10 * 60_000;

export const VOID_REASON = 'No rip landed before the timeout. Every bet is refunded in full.';

/** Result from the onchain resolution, enriched by the settled_rips record (card, proofs) when written. */
export function resultFromChain(rip: RipAccount, rec?: SettledRipRow): RipResult {
  const value = rec ? Number(rec.card_value) : rip.pulledValue;
  const packPrice = rec ? Number(rec.pack_price) : rip.packPrice;
  return {
    card: {
      name: rec?.card_name ?? 'Pulled card',
      set: rec?.pack_label ? accentPokemon(rec.pack_label) : '',
      grade: rec?.card_grade ?? '',
      serial: rec?.card_cert ?? rec?.cert_id ?? '',
      value,
      image: rec?.card_image ?? undefined,
      mint: rec?.card_mint ?? undefined,
    },
    cardLoaded: !!rec,
    ripTx: rec?.rip_sig ?? utils.bytes.bs58.encode(rip.ripSignature),
    ripSlot: rec?.rip_slot ?? undefined,
    ripAt: rec?.ripped_at ? Date.parse(rec.ripped_at) : rip.lockedAt,
    settledAt: rec ? Date.parse(rec.settled_at) : rip.lockedAt,
    // Outcome is the program's: pulled_value vs the market's pack price / chase threshold.
    hit: rip.pulledValue > rip.packPrice,
    chase: rip.pulledValue >= rip.chaseThreshold,
    certId: rec?.card_cert ?? rec?.cert_id ?? undefined,
    purchaseTx: rec?.purchase_sig ?? undefined,
    purchaseSlot: rec?.purchase_slot ?? undefined,
    resolveTx: rec?.resolve_sig ?? undefined,
    packPrice,
    packLabel: rec?.pack_label,
    packType: rec?.pack_type ?? undefined,
    buybackTx: rec?.buyback_sig ?? undefined,
    valueSource: rec?.value_source ?? undefined,
    flags: rec?.flags ?? undefined,
    multiplier: rec?.multiplier != null ? Number(rec.multiplier) : packPrice > 0 ? value / packPrice : undefined,
    memo: rec?.memo ?? undefined,
    ripMode: rec?.rip_mode === 'test' ? 'test' : rec?.rip_mode === 'real' ? 'real' : undefined,
  };
}

export function sessionFromChain(o: {
  rip: RipAccount;
  hit?: MarketAccount;
  chase?: MarketAccount;
  ripper: Ripper;
  bettorCount: number;
  feed: BetEvent[];
  settled?: SettledRipRow;
  lockTx?: string;
  me?: string;
  /** Plays the reveal while now < revealUntil. */
  revealUntil?: number;
  /** Betting timer chosen at GO LIVE, in seconds (stored off-chain; the program has no timer). */
  durationSecs?: number;
  /** Set for auto-rip markets (off-chain record). */
  auto?: AutoMeta;
  now: number;
}): RipSession {
  const { rip } = o;
  const pack = buildPack(rip.packName, rip.packPrice);
  const resolved = rip.status === 'Resolved';
  let status: RipSession['status'] = rip.status === 'Open' ? 'OPEN' : rip.status === 'Locked' ? 'LOCKED' : rip.refundMode ? 'VOID' : 'SETTLED';
  if (status === 'SETTLED' && o.revealUntil && o.now < o.revealUntil) status = 'RIPPING';
  return {
    id: rip.address,
    ripId: rip.id,
    hitMarket: rip.hitBrickMarket,
    chaseMarket: rip.chaseMarket,
    ripper: o.ripper,
    pack,
    chaseMultiple: pack.price > 0 ? Math.round((rip.chaseThreshold / pack.price) * 10) / 10 : HITZ_CONFIG.defaultChaseMultiple,
    chaseThreshold: rip.chaseThreshold,
    openedAt: rip.createdAt,
    // UI-only countdown; the program accepts bets until lock_rip.
    closesAt: rip.createdAt + (o.durationSecs ?? HITZ_CONFIG.defaultTimerSecs) * 1000,
    lockedAt: rip.lockedAt || undefined,
    lockSlot: rip.lockSlot || undefined,
    lockTx: o.settled?.lock_sig ?? o.lockTx,
    settleAt: o.revealUntil,
    status,
    pools: {
      HIT: o.hit?.totalA ?? 0,
      BRICK: o.hit?.totalB ?? 0,
      YES: o.chase?.totalA ?? 0,
      NO: o.chase?.totalB ?? 0,
    },
    bettorCount: o.bettorCount,
    feed: o.feed,
    // On auto markets the onchain ripper is the server wallet: nobody locks or rips from the browser.
    isMine: !o.auto && !!o.me && o.me === rip.ripper,
    auto: o.auto,
    betBlocked: !!o.me && (o.me === rip.ripper || o.me === o.auto?.creator || o.me === o.auto?.autoRipper),
    result: resolved && !rip.refundMode ? resultFromChain(rip, o.settled) : undefined,
    voidReason: rip.refundMode ? VOID_REASON : undefined,
    // Never locked 10 minutes after the timer ended: the ripper abandoned it.
    stale: rip.status === 'Open' && o.now > rip.createdAt + (o.durationSecs ?? HITZ_CONFIG.defaultTimerSecs) * 1000 + STALE_AFTER_MS,
  };
}

/** Lobby totals straight from the program's config counters. */
export function statsFromConfig(cfg: ConfigAccount | null): LobbyStats {
  return {
    marketsRun: cfg?.ripCount ?? 0,
    betsPlaced: cfg?.betCount ?? 0,
    volume: cfg?.volume ?? 0,
    uniqueBettors: cfg?.uniqueBettors ?? 0,
  };
}
