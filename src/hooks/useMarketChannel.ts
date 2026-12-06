import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type ReactionKind = 'flame' | 'brick' | 'skull' | 'crown';
const KINDS: readonly ReactionKind[] = ['flame', 'brick', 'skull', 'crown'];
const MAX_FLOATING = 24;

export interface FloatReaction {
  id: string;
  kind: ReactionKind;
  /** Horizontal start position, percent of the viewport. */
  x: number;
}

/** Realtime reactions and presence for one market, over a Supabase Realtime channel. */
export function useMarketChannel(sessionId?: string) {
  const [watching, setWatching] = useState(0);
  const [floats, setFloats] = useState<FloatReaction[]>([]);
  const chRef = useRef<RealtimeChannel | null>(null);
  const lastSend = useRef(0);

  useEffect(() => {
    if (!sessionId) return;
    const key = `v_${Math.random().toString(36).slice(2, 10)}`;
    const ch = supabase.channel(`market:${sessionId}`, { config: { broadcast: { self: true }, presence: { key } } });
    ch.on('broadcast', { event: 'reaction' }, ({ payload }) => {
      const kind = (payload as { kind?: string } | null)?.kind as ReactionKind | undefined;
      if (!kind || !KINDS.includes(kind)) return;
      setFloats((f) => [...f.slice(-(MAX_FLOATING - 1)), { id: `${Date.now()}${Math.random()}`, kind, x: 8 + Math.random() * 84 }]);
    });
    ch.on('presence', { event: 'sync' }, () => setWatching(Object.keys(ch.presenceState()).length));
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') void ch.track({ at: Date.now() });
    });
    chRef.current = ch;
    return () => {
      chRef.current = null;
      setWatching(0);
      void supabase.removeChannel(ch);
    };
  }, [sessionId]);

  const send = useCallback((kind: ReactionKind) => {
    const now = Date.now();
    if (now - lastSend.current < 150) return;
    lastSend.current = now;
    void chRef.current?.send({ type: 'broadcast', event: 'reaction', payload: { kind } });
  }, []);

  const done = useCallback((id: string) => setFloats((f) => f.filter((x) => x.id !== id)), []);

  return { watching, floats, send, done };
}
