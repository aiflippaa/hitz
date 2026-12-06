/**
 * Per-market reaction counts (flame, brick, skull, crown), stored in market_reactions and written only by the
 * hitz-react edge function. One shared cache so market pages, cards, the overlay and share cards all agree.
 */
import { callFn } from './fns';

export type ReactionKind = 'flame' | 'brick' | 'skull' | 'crown';
export type ReactionCounts = Record<ReactionKind, number>;
export const REACTION_KINDS: readonly ReactionKind[] = ['flame', 'brick', 'skull', 'crown'];
export const REACTION_LABEL: Record<ReactionKind, string> = { flame: 'FLAME', brick: 'BRICK', skull: 'SKULL', crown: 'CROWN' };

export const emptyCounts = (): ReactionCounts => ({ flame: 0, brick: 0, skull: 0, crown: 0 });

/** The most-used reactions that have at least one tap, biggest first. */
export function topReactions(c: ReactionCounts | undefined, n = 3): { kind: ReactionKind; n: number }[] {
  if (!c) return [];
  return REACTION_KINDS.map((kind) => ({ kind, n: c[kind] }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, n);
}

const counts = new Map<string, ReactionCounts>();
const asked = new Set<string>();
const queue = new Set<string>();
const subs = new Set<() => void>();
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const bump = () => {
  version++;
  subs.forEach((fn) => fn());
};
export const subscribeReactions = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const reactionsVersion = () => version;
export const peekReactions = (id?: string): ReactionCounts | undefined => (id ? counts.get(id) : undefined);

export function setReactionCounts(id: string, c: ReactionCounts) {
  counts.set(id, c);
  asked.add(id);
  bump();
}

interface CountsReply {
  counts: Record<string, ReactionCounts>;
  mine: Record<string, ReactionKind[]>;
}

async function flush() {
  timer = undefined;
  const batch = [...queue].slice(0, 60);
  batch.forEach((i) => queue.delete(i));
  if (!batch.length) return;
  const r = await callFn<CountsReply>('hitz-react', { action: 'counts', session_ids: batch });
  if (r.ok && r.counts) {
    for (const id of batch) counts.set(id, r.counts[id] ?? emptyCounts());
    bump();
  } else batch.forEach((i) => asked.delete(i));
  if (queue.size) timer = setTimeout(() => void flush(), 50);
}

/** Batched, cached lookup for cards and lists. */
export function requestReactions(id?: string) {
  if (!id || counts.has(id) || asked.has(id)) return;
  asked.add(id);
  queue.add(id);
  if (!timer) timer = setTimeout(() => void flush(), 60);
}

/** Fresh counts (and this wallet's own reactions) for one market. Used by the market page and share cards. */
export async function fetchReactions(id: string, wallet?: string): Promise<{ counts: ReactionCounts; mine: ReactionKind[] } | null> {
  const r = await callFn<CountsReply>('hitz-react', { action: 'counts', session_ids: [id], wallet });
  if (!r.ok || !r.counts) return null;
  const c = r.counts[id] ?? emptyCounts();
  setReactionCounts(id, c);
  return { counts: c, mine: r.mine?.[id] ?? [] };
}

export type ToggleResult = { ok: true; on: boolean; counts: ReactionCounts; mine: ReactionKind[] } | { ok: false; error: string; rate?: boolean };

export async function toggleReaction(id: string, kind: ReactionKind, wallet: string): Promise<ToggleResult> {
  const r = await callFn<{ on: boolean; counts: ReactionCounts; mine: ReactionKind[] }>('hitz-react', { action: 'toggle', session_id: id, kind, wallet });
  if (!r.ok) return { ok: false, error: r.error, rate: r.code === 'RATE' };
  setReactionCounts(id, r.counts);
  return { ok: true, on: r.on, counts: r.counts, mine: r.mine };
}
