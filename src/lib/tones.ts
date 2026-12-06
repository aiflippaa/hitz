import type { Side } from './types';

export type BetTone = 'hit' | 'brick' | 'chase';
export type RingTone = 'hit' | 'chase' | 'brick' | 'muted';

/** HIT → green, BRICK / NO → red, YES (chase) → gold. */
export const toneForSide = (side: Side): BetTone => (side === 'HIT' ? 'hit' : side === 'YES' ? 'chase' : 'brick');

/** Tone ramp shared by every countdown: green → gold under 10s → red under 5s. */
export const countdownTone = (secs: number, open: boolean): RingTone =>
  !open ? 'muted' : secs <= 5 ? 'brick' : secs <= 10 ? 'chase' : 'hit';

export const TONE_TEXT: Record<RingTone, string> = {
  hit: 'text-hit',
  chase: 'text-chase',
  brick: 'text-brick',
  muted: 'text-muted-foreground',
};
