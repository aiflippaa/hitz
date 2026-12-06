// ───────── Server time ─────────
// A phone with a wrong clock must still show the right countdown. The offset is measured once on load from the HTTP
// Date header of our own origin (same-origin, so the header is readable), corrected for half the round trip.
let offsetMs = 0;
let synced = false;

/** Current time on the server's clock. Falls back to the device clock until the offset is known. */
export const serverNow = (): number => Date.now() + offsetMs;

/** Measures the device clock error. Safe to call repeatedly; a failure keeps the previous offset. */
export async function syncClock(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const t0 = Date.now();
    const res = await fetch(`${window.location.origin}/favicon.svg?_=${t0}`, { method: 'HEAD', cache: 'no-store' });
    const t1 = Date.now();
    const header = res.headers.get('date');
    const server = header ? Date.parse(header) : NaN;
    if (!Number.isFinite(server)) return;
    // The Date header has 1 second resolution: ignore errors below 1.5s so a good clock is never made worse.
    const err = server + (t1 - t0) / 2 - t1;
    offsetMs = Math.abs(err) < 1500 ? 0 : err;
    synced = true;
  } catch {
    /* keep the device clock */
  }
}

export const clockSynced = () => synced;

/**
 * Countdown text that stays readable for long markets:
 *   24h 0m  ·  19h 15m  ·  4:59  ·  0:09   (one format everywhere; no seconds above 1 hour)
 */
export const fmtClock = (secs: number): string => {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor((s % 3600) / 60);
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${m}m`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Font size (px) that keeps `text` on one line inside `maxWidth`. Tabular display digits run about 0.58em wide,
 * so "19h 15m" gets a smaller size than "4:59" while short clocks keep the full `base` size.
 */
export const fitFont = (text: string, base: number, maxWidth: number): number =>
  Math.max(6, Math.floor(Math.min(base, maxWidth / (Math.max(1, text.length) * 0.58)) * 10) / 10);

/** Length of a market as a short label: 1m, 5m, 1h, 1h 30m, 24h. */
export const fmtDuration = (secs: number): string => {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${Math.max(1, m)}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

/** Total betting window of a session in seconds (closes minus opened). */
export const sessionDurationSecs = (s: { openedAt: number; closesAt: number }): number => Math.round((s.closesAt - s.openedAt) / 1000);

/** Shown when the timer hit 0:00 and the ripper has not locked yet. Bets stay open until the lock. */
export const WAITING_TO_LOCK = 'WAITING FOR RIPPER TO LOCK';

/** Auto-rip markets: the HITZ auto-ripper locks within seconds of 0:00, so nobody is being waited on. */
export const AUTO_LOCKING = 'LOCKING AUTOMATICALLY\u2026';

/** The 0:00 label for a market: auto-rip markets lock themselves. */
export const lockLabel = (s: { auto?: unknown }): string => (s.auto ? AUTO_LOCKING : WAITING_TO_LOCK);
