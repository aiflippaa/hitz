export type MarketKind = 'HIT_BRICK' | 'CHASE';
export type Side = 'HIT' | 'BRICK' | 'YES' | 'NO';
export type SessionStatus = 'OPEN' | 'LOCKED' | 'RIPPING' | 'SETTLED' | 'VOID';
export type PackTier = 'classic' | 'elite' | 'platinum' | 'legendary' | 'grandline' | 'rookie';
export type Outcome = 'hit' | 'brick' | 'chase';
export type BetState = 'PENDING' | 'WON' | 'LOST' | 'REFUND';

export interface Pack {
  id: string;
  name: string;
  line: string;
  price: number;
  tier: PackTier;
  /** menuCategory from Collector Crypt, e.g. "Pokemon". */
  category?: string;
  /** Official thumbnail from GET /api/machines. */
  image?: string;
  /** Official transparent pack art from GET /api/machines. */
  imageNobg?: string;
}

export interface Ripper {
  address: string;
  handle: string;
  rips: number;
}

export interface PulledCard {
  name: string;
  set: string;
  grade: string;
  /** Grading cert number from the card NFT metadata. */
  serial: string;
  value: number;
  /** Real slab photo from the card NFT metadata. */
  image?: string;
  mint?: string;
}

export type Pools = Record<Side, number>;

export interface RipResult {
  card: PulledCard;
  /** False until the settled_rips record (name, image, grade, cert) has been written by the resolver. */
  cardLoaded: boolean;
  /** Mainnet Collector Crypt Opened tx (the rip signature stored onchain). */
  ripTx: string;
  /** Mainnet slot of the Opened tx, when known. */
  ripSlot?: number;
  ripAt: number;
  settledAt: number;
  hit: boolean;
  chase: boolean;
  certId?: string;
  /** Mainnet pack purchase tx and slot. */
  purchaseTx?: string;
  purchaseSlot?: number;
  /** Devnet resolve_rip tx. */
  resolveTx?: string;
  /** Pack price paid in the purchase tx. */
  packPrice?: number;
  packLabel?: string;
  /** Collector Crypt packType, e.g. "pokemon_50". */
  packType?: string;
  /** Mainnet buyback tx that fixed the card value, when known. */
  buybackTx?: string;
  /** Where the value came from: the mainnet buyback tx, or the Collector Crypt API. */
  valueSource?: string;
  /** Disagreements between Collector Crypt API data and chain data. Chain wins; these are shown as warnings. */
  flags?: string[];
  /** buyback value / pack price */
  multiplier?: number;
  memo?: string;
  /** Collector Crypt environment: 'test' (dev-gacha, devnet cards) or 'real' (mainnet). */
  ripMode?: 'test' | 'real';
}

/** One entry in a market's live bet feed. */
export interface BetEvent {
  id: string;
  name: string;
  side: Side;
  amount: number;
  at: number;
  mine?: boolean;
  /** Bettor wallet, when known (real bets). Used for .sol name lookup. */
  address?: string;
}

/** Lobby stats strip, computed from the markets that exist. */
export interface LobbyStats {
  marketsRun: number;
  betsPlaced: number;
  volume: number;
  uniqueBettors: number;
}

/** One rip = two markets (HIT/BRICK + CHASE) sharing a lifecycle. */
export interface RipSession {
  /** Rip PDA (base58). */
  id: string;
  /** Onchain rip counter id. */
  ripId: number;
  hitMarket: string;
  chaseMarket: string;
  ripper: Ripper;
  pack: Pack;
  chaseMultiple: number;
  chaseThreshold: number;
  openedAt: number;
  closesAt: number;
  lockedAt?: number;
  /** Devnet slot at which betting locked. */
  lockSlot?: number;
  lockTx?: string;
  ripScheduledAt?: number;
  settleAt?: number;
  status: SessionStatus;
  pools: Pools;
  bettorCount: number;
  /** Newest first, capped. */
  feed: BetEvent[];
  isMine: boolean;
  result?: RipResult;
  /** Real rip result waiting for the RIPPING animation to finish. */
  pendingResult?: RipResult;
  voidReason?: string;
  /** OPEN but never locked, 10 minutes after the timer ended. Hidden from Live Now; no new bets in the UI. */
  stale?: boolean;
  /** Auto-rip market: the HITZ auto-ripper is the onchain ripper; `ripper` above is the human creator. */
  auto?: AutoMeta;
  /** The connected wallet may not bet here (the creator, the auto-ripper wallet or the onchain ripper). */
  betBlocked?: boolean;
}

export interface AutoMeta {
  creator: string;
  autoRipper: string;
  /** open, locking, locked, buying, bought, opening, opened, settled, or failed. */
  step: string;
  error?: string | null;
  lockSig?: string | null;
  purchaseSig?: string | null;
}

export interface Bet {
  id: string;
  sessionId: string;
  side: Side;
  amount: number;
  placedAt: number;
  claimed: boolean;
  wallet?: string;
  /** Market PDA the bet sits in. */
  market?: string;
}
