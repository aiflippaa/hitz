import { useEffect, useState } from 'react';

/** Re-renders on an interval and returns the current timestamp. */
export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useCountdown(openedAt: number, closesAt: number) {
  const now = useNow(200);
  const total = closesAt - openedAt;
  const remainingMs = Math.max(0, closesAt - now);
  return {
    now,
    remainingMs,
    secs: Math.ceil(remainingMs / 1000),
    progress: total > 0 ? remainingMs / total : 0,
  };
}
