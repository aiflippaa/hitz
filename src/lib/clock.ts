/** mm:ss for market countdowns (3:00, 0:45, 0:00). */
export const fmtClock = (secs: number): string => {
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Shown when the timer hit 0:00 and the ripper has not locked yet. Bets stay open until the lock. */
export const WAITING_TO_LOCK = 'WAITING FOR RIPPER TO LOCK';
