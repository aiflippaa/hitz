export type RipErrorCode =
  | 'BAD_INPUT'
  | 'RPC_MISSING'
  | 'RPC_FAILED'
  | 'TX_NOT_FOUND'
  | 'NOT_A_RIP'
  | 'NOT_OPENED'
  | 'INCOMPLETE'
  | 'VALUE_NOT_FOUND'
  | 'TOO_EARLY'
  | 'TIMEOUT';

/** Every failure in rip detection surfaces as one of these codes so the UI can explain it. */
export class RipError extends Error {
  readonly code: RipErrorCode;

  constructor(code: RipErrorCode, message: string) {
    super(message);
    this.name = 'RipError';
    this.code = code;
  }
}

export const toRipError = (e: unknown): RipError =>
  e instanceof RipError ? e : new RipError('RPC_FAILED', e instanceof Error ? e.message : String(e));

export const RIP_ERROR_TITLES: Record<RipErrorCode, string> = {
  BAD_INPUT: 'Invalid input',
  RPC_MISSING: 'Helius RPC not configured',
  RPC_FAILED: 'RPC request failed',
  TX_NOT_FOUND: 'Transaction not found',
  NOT_A_RIP: 'Not a Collector Crypt rip',
  NOT_OPENED: 'Pack not opened yet',
  INCOMPLETE: 'Rip incomplete',
  VALUE_NOT_FOUND: 'Card value not found',
  TOO_EARLY: 'Rip happened before the lock',
  TIMEOUT: 'Gave up waiting',
};
