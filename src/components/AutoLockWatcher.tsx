import { useEffect, useRef, useState } from 'react';
import { useHitz } from '@/hooks/useHitz';
import { useNow } from '@/hooks/useNow';
import { useToast } from '@/hooks/use-toast';
import { setLocking } from '@/lib/autoLock';

/**
 * The program only lets the ripper lock, so nobody else can do it for them. When the timer hits 0:00 and the connected
 * wallet is the ripper, open the lock_rip signature in Solflare automatically. If the tab is hidden at 0:00 it waits
 * (everyone else sees WAITING FOR RIPPER TO LOCK) and fires, with a toast, as soon as the ripper is back.
 * One attempt per market: if they reject it, LOCK & RIP stays available as a manual button.
 */
export default function AutoLockWatcher() {
  const { sessions, lockRip } = useHitz();
  const { toast } = useToast();
  const now = useNow(1000);
  const tried = useRef(new Set<string>());
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!visible) return;
    for (const s of sessions) {
      if (!s.isMine || s.status !== 'OPEN' || now < s.closesAt || tried.current.has(s.id)) continue;
      tried.current.add(s.id);
      const late = now - s.closesAt > 5000;
      toast({
        title: late ? 'Welcome back, your timer ended' : 'Timer ended, locking now',
        description: 'Confirm the lock in Solflare to stop betting and open your pack.',
      });
      setLocking(s.id, true);
      void lockRip(s.id)
        .then((res) => {
          if (!res.ok) toast({ title: 'Auto-lock did not go through', description: `${res.error} Tap LOCK & RIP to try again.`, variant: 'destructive' });
        })
        .finally(() => setLocking(s.id, false));
      break; // one Solflare prompt at a time
    }
  }, [sessions, now, visible, lockRip, toast]);

  return null;
}
