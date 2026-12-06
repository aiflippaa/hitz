import { useState } from 'react';
import { Link } from 'react-router-dom';
import PackArt from './PackArt';
import { useMachines } from '@/hooks/useMachines';
import { usd } from '@/lib/format';
import { buildPack } from '@/lib/sessions';

/**
 * Slow auto-scrolling strip of the live Collector Crypt pack machines. Pauses on touch/hover,
 * fades at both edges, and falls back to a swipeable row when reduced motion is requested.
 */
export default function PackMarquee() {
  const { machines, status } = useMachines();
  const [paused, setPaused] = useState(false);

  if (!machines.length) {
    return (
      <div className="flex h-[176px] items-center gap-3 overflow-hidden" aria-busy={status === 'loading'}>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-[150px] w-24 shrink-0 animate-pulse rounded-2xl bg-surface-sunken" />
        ))}
      </div>
    );
  }

  // Two copies make the -50% loop seamless; the duplicate is hidden from assistive tech.
  const loop = [...machines, ...machines];
  const duration = Math.max(40, machines.length * 6);

  return (
    <div
      className="relative -mx-4 overflow-hidden motion-reduce:overflow-x-auto md:mx-0"
      style={{ maskImage: 'linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)' }}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onTouchCancel={() => setPaused(false)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <ul
        className="flex w-max gap-4 px-4 animate-marquee motion-reduce:animate-none"
        style={{ animationDuration: `${duration}s`, animationPlayState: paused ? 'paused' : 'running' }}
      >
        {loop.map((m, i) => (
          <li key={`${m.code}-${i}`} aria-hidden={i >= machines.length || undefined} className="shrink-0">
            <Link
              to={`/ripper?pack=${encodeURIComponent(m.code)}`}
              tabIndex={i >= machines.length ? -1 : undefined}
              className="group flex w-28 flex-col items-center gap-1.5 transition-transform duration-200 ease-hitz active:scale-95"
            >
              <PackArt pack={buildPack(m.code, m.price)} size="md" />
              <span className="w-full break-words text-balance text-center text-xs font-semibold leading-tight">{m.name}</span>
              <span className="font-display text-base leading-none tabular-nums text-muted-foreground">{usd(m.price, m.price % 1 !== 0)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
