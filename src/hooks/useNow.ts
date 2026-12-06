import { useEffect, useState } from 'react';
import { serverNow } from '@/lib/clock';

/** Re-renders on an interval and returns the current timestamp on the server's clock (not the device clock). */
export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), intervalMs);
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
