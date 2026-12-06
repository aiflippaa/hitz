/** HITZ protocol parameters. The program enforces payouts and the refund timeout; the betting window is UI-only. */
export const HITZ_CONFIG = {
  /** Preset timer chips on GO LIVE, in seconds. The program has no betting timer (it accepts bets until LOCK), so these are off-chain only. */
  timerOptions: [60, 300, 900, 3600, 21600, 86400] as const,
  /** Shortest and longest market the app and edge functions accept. */
  minDurationSecs: 60,
  maxDurationSecs: 86400,
  /** Pre-selected on GO LIVE (5m). */
  defaultDurationSecs: 300,
  /** Timer assumed for old markets that have no stored choice (3 MIN). */
  defaultTimerSecs: 180,
  /** No rip this long after LOCK → refund mode (REFUND_TIMEOUT in the program). */
  voidTimeoutSecs: 900,
  /** Default CHASE threshold as a multiple of pack price. */
  defaultChaseMultiple: 10,
  chaseMultipleOptions: [5, 10, 20] as const,
  /** Test USDC minted by the program's faucet instruction. */
  faucetAmount: 100,
  /** Quick amount chips on the market screen (test USDC). */
  betPresets: [1, 5, 10, 25] as const,
  defaultBet: 5,
  /** Max entries kept in a market's live bet feed. */
  feedCap: 24,
} as const;

/** Deployed HITZ program on devnet. */
export const PROGRAM_ID = 'Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa';
/** Config PDA (seeds: "config", authority). */
export const CONFIG_PDA = '2nMnz2KmUN4DZWfeoKAruwLx1gMRnrbLTDn9tTJyqhwT';
/** Test USDC mint (6 decimals), a program PDA (seeds: "usdc_mint"). Only the program's faucet mints it. */
export const USDC_MINT = '3v8bWS213PiJqKEJAvWKmVGfVHgZD49tCKeXphVozoRC';
export const USDC_DECIMALS = 6;
/** Devnet genesis hash, used to detect a wrong-network RPC. */
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';

export const SITE_URL = 'https://hitz.rip';
