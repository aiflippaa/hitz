import { createContext } from 'react';
import type { Bet, LobbyStats, Pack, RipSession, Side } from './types';

export type TxResult = { ok: true; signature: string } | { ok: false; error: string };
export type ClaimResult = { ok: true; amount: number; signatures: string[] } | { ok: false; error: string };
export type GoLiveResult = { ok: true; sessionId: string; signature: string } | { ok: false; error: string };

/** Every market action is a transaction on the deployed devnet program, signed in Solflare. */
export interface HitzStore {
  /** All rips from program accounts, newest first. */
  sessions: RipSession[];
  /** The connected wallet's Bet accounts. */
  bets: Bet[];
  /** Program config counters (rips, bets, volume, unique bettors). */
  stats: LobbyStats;
  /** Test USDC balance of the connected wallet. */
  balance: number;
  /** First chain snapshot has loaded. */
  ready: boolean;
  /** Last chain read failed. */
  loadError: string | null;
  placeBet: (sessionId: string, side: Side, amount: number) => Promise<TxResult>;
  claimSession: (sessionId: string) => Promise<ClaimResult>;
  claimAll: () => Promise<ClaimResult>;
  faucet: () => Promise<TxResult>;
  goLive: (input: { pack: Pack; chaseMultiple: number; durationSecs: number; streamUrl?: string | null }) => Promise<GoLiveResult>;
  /** Ripper-only lock_rip. The real devnet lock slot is recorded onchain. */
  lockRip: (sessionId: string) => Promise<TxResult>;
  refresh: () => void;
}

export const HitzStoreContext = createContext<HitzStore | null>(null);
