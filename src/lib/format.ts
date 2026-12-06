const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const usd = (n: number, cents = false) => (cents ? usd2 : usd0).format(n);

export const amount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const mult = (x: number) => (x > 0 ? `${x.toFixed(2)}x` : '—');

export const shortAddr = (a: string, n = 4) => (a.length > n * 2 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);

export const fmtSlot = (s: number) => s.toLocaleString('en-US');

/** Collector Crypt spells it "Pokemon"; we always show the accent. Keeps the original casing. */
export const accentPokemon = (s: string) =>
  s.replace(/pokemon/gi, (m) => (m === m.toUpperCase() ? 'POKÉMON' : m[0] === 'P' ? 'Pokémon' : 'pokémon'));

/** Block time (ms) in the viewer's local time zone, with seconds. */
export const fmtTimeLocal = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

/** Block time (ms) in UTC, e.g. "2026-12-03 14:03:22 UTC". */
export const fmtTimeUtc = (ms: number) => `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC`;

export const timeAgo = (ts: number, now: number) => {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
};

export const mmss = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const randomBase58 = (len: number) =>
  Array.from({ length: len }, () => B58[Math.floor(Math.random() * B58.length)]).join('');
