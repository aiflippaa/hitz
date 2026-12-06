import { supabase } from './supabase';

/**
 * Nudges the server-side indexer / resolver. Both functions are rate-limited on the server
 * (and run every minute on a schedule); this adds a client-side throttle so tabs don't spam them.
 */
const last: Record<string, number> = {};
const MIN_GAP_MS = 10_000;

function kick(fn: 'hitz-indexer' | 'hitz-resolver', force = false) {
  const now = Date.now();
  if (!force && now - (last[fn] ?? 0) < MIN_GAP_MS) return Promise.resolve();
  last[fn] = now;
  return supabase.functions
    .invoke(fn, { body: {} })
    .then(() => undefined)
    .catch(() => undefined);
}

export const syncIndexer = (force = false) => kick('hitz-indexer', force);
export const syncResolver = (force = false) => kick('hitz-resolver', force);
