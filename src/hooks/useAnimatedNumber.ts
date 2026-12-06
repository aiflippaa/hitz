import { useEffect, useRef, useState } from 'react';

/** Tweens from the currently shown value to `target` (ease-out cubic). */
export function useAnimatedNumber(target: number, { duration = 900, delay = 0, from }: { duration?: number; delay?: number; from?: number } = {}) {
  const [shown, setShown] = useState(from ?? target);
  const shownRef = useRef(shown);

  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  useEffect(() => {
    const start = shownRef.current;
    if (start === target) return;
    let raf = 0;
    const startAt = performance.now() + delay;
    const loop = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - startAt) / duration));
      setShown(start + (target - start) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, delay]);

  return shown;
}
