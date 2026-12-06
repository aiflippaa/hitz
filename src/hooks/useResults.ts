import { useCallback, useEffect, useState } from 'react';
import { loadResults, peekSnapshot, STREAK_MIN, subscribeResults } from '@/lib/social';

/** Shared, cached view of all recorded bet results. */
export function useResults() {
  const [snap, setSnap] = useState(peekSnapshot);
  const [loading, setLoading] = useState(!peekSnapshot());
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback((force = false) => {
    setLoading(true);
    setError(null);
    loadResults(force)
      .then((s) => setSnap(s))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load results.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
    return subscribeResults(() => setSnap(peekSnapshot()));
  }, [reload]);

  return { rows: snap?.rows ?? [], profiles: snap?.profiles, loading, error, reload };
}

/** Current win streak for a wallet, or 0 when it is below the display threshold. */
export function useStreak(address?: string) {
  const { profiles } = useResults();
  if (!address) return 0;
  const s = profiles?.get(address)?.streak ?? 0;
  return s >= STREAK_MIN ? s : 0;
}
