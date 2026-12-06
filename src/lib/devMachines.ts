/**
 * Test mode pack list. Test rips are bought on Collector Crypt's DEV environment (dev-gacha), whose machine
 * codes and stock differ from production, so the prod list in machines.ts must not be used to decide what a
 * test rip can buy. Cached in memory for 5 minutes.
 */
import { fetchMachines, type Machine } from './ccApi';
import { RIP_MODES } from './gacha';

const TTL_MS = 5 * 60_000;
let cache: { at: number; list: Machine[] } | null = null;
let inflight: Promise<Machine[]> | null = null;

export function loadDevMachines(force = false): Promise<Machine[]> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return Promise.resolve(cache.list);
  if (inflight) return inflight;
  inflight = fetchMachines(RIP_MODES.test.base)
    .then((list) => {
      if (!list.length) throw new Error(`${RIP_MODES.test.base}/api/machines returned no packs.`);
      cache = { at: Date.now(), list };
      return list;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export type TestPackPick =
  | { kind: 'exact'; machine: Machine }
  | { kind: 'substitute'; machine: Machine }
  | { kind: 'none'; reason: string };

const samePrice = (a: number, b: number) => Math.abs(a - b) < 0.005;
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));

/**
 * The dev machine to buy for a market. Exact code first (if it has stock). Otherwise the closest dev pack at the
 * SAME price (same category and name words rank higher, then stock), because the market's payout is built on that price.
 */
export function pickTestPack(code: string, price: number, name: string, category: string | undefined, dev: Machine[]): TestPackPick {
  const exact = dev.find((m) => m.code === code);
  if (exact && samePrice(exact.price, price) && (exact.stock === undefined || exact.stock > 0)) return { kind: 'exact', machine: exact };

  const nameWords = words(name);
  const candidates = dev
    .filter((m) => m.code !== code && samePrice(m.price, price) && (m.stock === undefined || m.stock > 0))
    .map((m) => ({
      m,
      score: (category && m.category === category ? 4 : 0) + [...words(m.name)].filter((w) => nameWords.has(w)).length,
    }))
    .sort((a, b) => b.score - a.score || (b.m.stock ?? 0) - (a.m.stock ?? 0) || a.m.order - b.m.order);
  if (candidates.length) return { kind: 'substitute', machine: candidates[0].m };

  if (exact && !samePrice(exact.price, price)) return { kind: 'none', reason: `"${code}" costs $${exact.price} in Test mode, the market is for $${price}, and no other test pack costs $${price}.` };
  if (exact) return { kind: 'none', reason: `"${code}" is sold out in Test mode and no other test pack costs $${price}.` };
  return { kind: 'none', reason: `No test pack costs $${price}.` };
}
