import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useToast } from '@/hooks/use-toast';
import {
  emptyCounts,
  fetchReactions,
  peekReactions,
  reactionsVersion,
  setReactionCounts,
  subscribeReactions,
  toggleReaction,
  type ReactionKind,
} from '@/lib/reactions';
import { supabase } from '@/lib/supabase';

/**
 * Live reaction counts for one market, plus this wallet's own reactions.
 * Counts update for everyone watching through realtime changes to market_reactions; taps are optimistic and
 * reconciled with the server's answer. Reacting needs a connected wallet but no signature and no fee.
 */
export function useMarketReactions(sessionId?: string) {
  const { address, requireWallet } = useHitzWallet();
  const { toast } = useToast();
  useSyncExternalStore(subscribeReactions, reactionsVersion);
  const counts = peekReactions(sessionId) ?? emptyCounts();

  const [mine, setMine] = useState<ReactionKind[]>([]);
  const mineRef = useRef(mine);
  mineRef.current = mine;
  const addrRef = useRef(address);
  addrRef.current = address;
  const busy = useRef(new Set<ReactionKind>());

  // Load on open, and again when the wallet changes (so your own taps light up).
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    void fetchReactions(sessionId, address ?? undefined).then((r) => live && r && setMine(r.mine));
    return () => {
      live = false;
    };
  }, [sessionId, address]);

  // Everyone's taps arrive as table changes. Refetch (debounced) instead of trusting a payload: it also covers deletes.
  useEffect(() => {
    if (!sessionId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`rx-${sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'market_reactions' }, (p) => {
        const row = (p.new && 'session_id' in p.new ? p.new : p.old) as { session_id?: string } | undefined;
        if (row?.session_id !== sessionId) return;
        if (t) clearTimeout(t);
        t = setTimeout(() => void fetchReactions(sessionId, addrRef.current ?? undefined).then((r) => r && setMine(r.mine)), 300);
      })
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      void supabase.removeChannel(channel);
    };
  }, [sessionId]);

  /** Toggles one reaction. `onAdded` runs only when the tap adds it (float, sound), never when it removes it. */
  const react = useCallback(
    (kind: ReactionKind, onAdded?: () => void) => {
      if (!sessionId) return;
      requireWallet(() => {
        const wallet = addrRef.current;
        if (!wallet || busy.current.has(kind)) return;
        busy.current.add(kind);
        const was = mineRef.current.includes(kind);
        const before = peekReactions(sessionId) ?? emptyCounts();
        setMine((m) => (was ? m.filter((k) => k !== kind) : [...m, kind]));
        setReactionCounts(sessionId, { ...before, [kind]: Math.max(0, before[kind] + (was ? -1 : 1)) });
        if (!was) onAdded?.();
        void toggleReaction(sessionId, kind, wallet)
          .then((r) => {
            if (r.ok) {
              setMine(r.mine);
              return;
            }
            setMine((m) => (was ? [...m, kind] : m.filter((k) => k !== kind)));
            setReactionCounts(sessionId, before);
            toast({ title: r.rate ? 'Slow down a little' : 'Reaction not saved', description: r.rate ? 'Too many reactions in a minute.' : 'Please try again.', variant: 'destructive' });
          })
          .finally(() => busy.current.delete(kind));
      });
    },
    [sessionId, requireWallet, toast],
  );

  return { counts, mine, react };
}
