import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import FeaturedLiveCard from '@/components/FeaturedLiveCard';
import HomeHero from '@/components/HomeHero';
import HowItWorks from '@/components/HowItWorks';
import PackMarquee from '@/components/PackMarquee';
import RipGrid from '@/components/RipGrid';
import StatsStrip from '@/components/StatsStrip';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { useFollows } from '@/hooks/useFollows';
import { useHitz } from '@/hooks/useHitz';

const Index = () => {
  const { sessions } = useHitz();
  const { following } = useFollows();

  const { live, settled } = useMemo(() => {
    const rank = { OPEN: 0, LOCKED: 1, RIPPING: 1, SETTLED: 2, VOID: 2 } as const;
    const live = sessions
      // Stale markets (never locked, 10 min past the timer) are not live.
      .filter((s) => (s.status === 'OPEN' && !s.stale) || s.status === 'LOCKED' || s.status === 'RIPPING')
      .sort(
        (a, b) =>
          // Followed rippers first, then open before locked, then soonest to close.
          Number(following.has(b.ripper.address)) - Number(following.has(a.ripper.address)) ||
          rank[a.status] - rank[b.status] ||
          a.closesAt - b.closesAt,
      );
    const settled = sessions
      .filter((s) => s.status === 'SETTLED' || s.status === 'VOID')
      .sort((a, b) => (b.result?.settledAt ?? b.closesAt) - (a.result?.settledAt ?? a.closesAt))
      .slice(0, 6);
    return { live, settled };
  }, [sessions, following]);

  return (
    <div className="flex flex-col gap-6 md:gap-10">
      <HomeHero featured={live[0]} />
      <PackMarquee />

      {live.length ? (
        <section className="flex flex-col gap-3">
          <header className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-hit animate-live-pulse" />
            <h2 className="font-display text-2xl uppercase leading-none">Live now</h2>
          </header>
          <FeaturedLiveCard session={live[0]} />
        </section>
      ) : (
        <div className="hitz-card flex items-center justify-between gap-3 p-4">
          <p className="text-sm font-semibold">No live rips right now</p>
          <Link to="/ripper" className={actionButtonVariants({ tone: 'hit', size: 'lg' })}>
            Go live
          </Link>
        </div>
      )}

      {live.length > 1 && <RipGrid title={<h2 className="font-display text-xl uppercase leading-none">More live</h2>} sessions={live.slice(1)} />}

      <RipGrid
        title={<h2 className="font-display text-2xl uppercase leading-none text-muted-foreground">Just settled</h2>}
        sessions={settled}
        empty="No settled rips yet."
      />

      <HowItWorks />
      <StatsStrip />
    </div>
  );
};

export default Index;
