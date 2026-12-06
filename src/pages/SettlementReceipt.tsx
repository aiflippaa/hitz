import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BackLink from '@/components/BackLink';
import ChainProof from '@/components/ChainProof';
import EmptyState from '@/components/EmptyState';
import MarketStatusPill from '@/components/MarketStatusPill';
import OutcomeSummary from '@/components/OutcomeSummary';
import RipperBadge from '@/components/RipperBadge';
import SessionPositions from '@/components/SessionPositions';
import SlabReveal from '@/components/SlabReveal';
import ValueMeter from '@/components/ValueMeter';
import { useHitz } from '@/hooks/useHitz';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { outcomeOf } from '@/lib/parimutuel';

const SettlementReceipt = () => {
  const { sessionId } = useParams();
  const { sessions } = useHitz();
  const session = sessions.find((s) => s.id === sessionId);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setFlipped(true), 300);
    return () => clearTimeout(t);
  }, []);

  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/me" label="My bets" />
        <EmptyState title="Receipt not found" body="This market is no longer in the feed." />
      </div>
    );
  }

  const final = session.status === 'SETTLED' || session.status === 'VOID';
  if (!final) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/" label="Live" />
        <EmptyState
          title="Not settled yet"
          body="The receipt shows up once the rip has been read from chain."
          action={
            <Link to={`/market/${session.id}`} className={actionButtonVariants({ tone: 'hit', size: 'md' })}>
              Watch it live
            </Link>
          }
        />
      </div>
    );
  }

  const card = session.result?.card;
  const cardLoaded = !!session.result?.cardLoaded;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <BackLink to={`/market/${session.id}`} label="Market" />
        <MarketStatusPill status={session.status} />
      </div>

      <div>
        <p className="kicker">Settlement receipt</p>
        <h1 className="mt-1 break-words text-balance font-display text-3xl uppercase leading-[1.05]">{session.pack.name}</h1>
      </div>
      <RipperBadge ripper={session.ripper} />

      {card ? (
        <>
          <section className="hitz-card stage-spotlight flex flex-col items-center gap-4 p-6">
            {cardLoaded ? (
              <>
                <SlabReveal pack={session.pack} card={card} outcome={outcomeOf(session)} flipped={flipped} />
                <div className="text-center">
                  <p className="font-display text-2xl uppercase leading-none">{card.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[card.grade, card.serial && `Cert ${card.serial}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-3" aria-busy="true">
                <div className="h-[336px] w-[210px] animate-pulse rounded-2xl bg-surface-sunken" />
                <div className="h-5 w-40 animate-pulse rounded bg-surface-sunken" />
                <div className="h-3 w-28 animate-pulse rounded bg-surface-sunken" />
              </div>
            )}
          </section>
          <section className="hitz-card p-4">
            <ValueMeter value={card.value} packPrice={session.pack.price} chaseThreshold={session.chaseThreshold} delay={0.6} />
          </section>
        </>
      ) : (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">{session.voidReason}</p>
      )}

      <OutcomeSummary session={session} />
      <SessionPositions session={session} />
      <ChainProof session={session} />
    </div>
  );
};

export default SettlementReceipt;
