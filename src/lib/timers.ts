/**
 * Betting timer per market. The onchain program has no timer, so the duration picked at GO LIVE is stored
 * server-side (hitz-timer edge function) and read by every device. It only drives the countdown: bets stay
 * open until the ripper locks.
 */
import { supabase } from './supabase';

export async function setMarketTimer(rip: string, durationSecs: number): Promise<void> {
  const { error } = await supabase.functions.invoke('hitz-timer', { body: { action: 'set', rip, durationSecs } });
  if (error) throw new Error(error.message);
}

/** Stored durations (seconds) for the given rips. Rips without a stored choice are omitted. */
export async function fetchTimers(rips: string[]): Promise<Map<string, number>> {
  if (!rips.length) return new Map();
  const { data, error } = await supabase.functions.invoke('hitz-timer', { body: { action: 'get', rips: rips.slice(0, 100) } });
  if (error) throw new Error(error.message);
  return new Map(Object.entries((data?.timers ?? {}) as Record<string, number>));
}
