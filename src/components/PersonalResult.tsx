import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import ActionButton from './ActionButton';
import CardArt from './CardArt';
import ResultTag from './ResultTag';
import ShareWin from './ShareWin';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useHitz } from '@/hooks/useHitz';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { usd } from '@/lib/format';
import { failureToast } from '@/lib/failure';
import { buildPositions, summarize } from '@/lib/positions';
import { marketOf, refundWhy } from '@/lib/parimutuel';
import { playClaim, playLose, playWin } from '@/lib/sound';
import ShareMenu from './ShareMenu';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

type Kind = 'won' | 'lost' | 'refunded' | 'none';

/**
 * Personal result for the connected wallet after settlement:
 * WON (+$X, holo, card, CLAIM, share) · LOST (-$X, card, next rip) · REFUNDED ($X, CLAIM) · no position (HIT/BRICK + card).
 * Refunds are never counted as winnings.
 */
export default function PersonalResult({ session, ready }: { session: RipSession; ready: boolean }) {
  const { bets, claimSession } = useHitz();
  const { toast } = useToast();
  const positions = useMemo(() => buildPositions(bets.filter((b) => b.sessionId === session.id), [session]), [bets, session]);
  const { claimable } = summarize(positions);

  const played = positions.filter((p) => p.state !== 'REFUND');
  const refunds = positions.filter((p) => p.state === 'REFUND');
  const playedStake = played.reduce((s, p) => s + p.bet.amount, 0);
  const playedPayout = played.reduce((s, p) => s + p.payout, 0);
  const net = playedPayout - playedStake;
  const refundTotal = refunds.reduce((s, p) => s + p.payout, 0);
  const refundClaimable = refunds.filter((p) => !p.bet.claimed).reduce((s, p) => s + p.payout, 0);
  // Breakdown of the claim: winning positions pay stake + profit; losing positions come off to give the net.
  const winners = played.filter((p) => p.state === 'WON');
  const winStake = winners.reduce((s, p) => s + p.bet.amount, 0);
  const winPayout = winners.reduce((s, p) => s + p.payout, 0);
  const lostStake = played.filter((p) => p.state === 'LOST').reduce((s, p) => s + p.bet.amount, 0);
  const kind: Kind = !positions.length ? 'none' : !played.length ? 'refunded' : net > 0 ? 'won' : 'lost';
  const target = kind === 'won' ? net : kind === 'lost' ? -net : kind === 'refunded' ? refundTotal : 0;
  const shown = useAnimatedNumber(ready ? target : 0, { from: 0, duration: 1200 });

  const result = session.result;
  const settled = session.status === 'SETTLED' && !!result;
  const visible = ready && (settled || refunds.length > 0);
  const done = Math.abs(shown - target) < 0.005;

  // Win / loss screen sound once, when the number finishes counting up.
  const sounded = useRef(false);
  useEffect(() => {
    if (!visible || !done || sounded.current) return;
    if (kind === 'won') playWin();
    else if (kind === 'lost') playLose();
    else return;
    sounded.current = true;
  }, [visible, done, kind]);

  if (!visible) return null;
  const claim = () =>
    void claimSession(session.id).then((res) => {
      if (res.ok) {
        playClaim();
        toast({ title: `Claimed ${usd(res.amount, true)}`, description: 'Sent to your test USDC balance.' });
      } else {
        toast(failureToast('Claim', res.error, 'Your payout is safe onchain. Tap Claim to try again.'));
      }
    });

  const claimBtn =
    claimable > 0 ? (
      <ActionButton tone="hit" size="xl" block onClick={claim}>
        Claim {usd(claimable, true)}
        {refundClaimable > 0 && kind !== 'refunded' ? ` (incl. ${usd(refundClaimable, true)} refund)` : ''}
      </ActionButton>
    ) : (
      <div className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border border-hit/40 px-5 font-display text-xl uppercase text-hit">
        <Check className="h-5 w-5" strokeWidth={3} /> Claimed
      </div>
    );

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
      className={cn('hitz-card flex flex-col items-center gap-4 p-5 text-center', kind === 'won' && 'holo border-hit/50 shadow-glow-hit', kind === 'lost' && 'border-brick/30')}
    >
      {kind === 'won' && (
        <p className="font-display text-6xl uppercase leading-none tabular-nums text-hit text-glow-hit">You won +{usd(shown, true)}</p>
      )}
      {kind === 'lost' && <p className="font-display text-6xl uppercase leading-none tabular-nums text-brick">You lost -{usd(shown, true)}</p>}
      {kind === 'refunded' && <p className="font-display text-6xl uppercase leading-none tabular-nums">Refunded {usd(shown, true)}</p>}
      {kind === 'refunded' && refunds[0] && (
        <p className="-mt-2 text-sm text-muted-foreground">
          Refunded — {refundWhy(session, marketOf(refunds[0].bet.side))}. Your stake comes back in full.
        </p>
      )}
      {kind === 'none' && result && (
        <div className="flex justify-center gap-2">
          <ResultTag kind={result.hit ? 'hit' : 'brick'} holo={result.hit} size="xl">
            {result.hit ? 'Hit' : 'Brick'}
          </ResultTag>
          {result.chase && (
            <ResultTag kind="chase" holo size="xl">
              Chase
            </ResultTag>
          )}
        </div>
      )}

      {kind !== 'none' && result && (
        <div className="flex gap-2">
          <ResultTag kind={result.hit ? 'hit' : 'brick'} holo={result.hit} size="md">
            {result.hit ? 'Hit' : 'Brick'}
          </ResultTag>
          {result.chase && (
            <ResultTag kind="chase" holo size="md">
              Chase
            </ResultTag>
          )}
        </div>
      )}

      {result && (
        <div className="flex w-full max-w-[16rem] flex-col items-center gap-2">
          <div className="aspect-[5/7] w-full overflow-hidden rounded-xl border border-hairline bg-surface-sunken p-1.5">
            <CardArt card={result.card} />
          </div>
          <p className="text-sm text-muted-foreground">
            {result.card.name} · <b className="tabular-nums text-foreground">{usd(result.card.value, true)}</b>
          </p>
        </div>
      )}

      {kind === 'won' && refundTotal > 0 && <p className="text-xs text-muted-foreground">Plus {usd(refundTotal, true)} refunded from your other bets.</p>}
      {kind === 'lost' && refundTotal > 0 && <p className="text-xs text-muted-foreground">{usd(refundTotal, true)} of your bets were refunded, not lost.</p>}

      {done && kind === 'won' && claimBtn}
      {done && winPayout > 0 && (
        <div className="text-xs tabular-nums text-muted-foreground">
          <p>
            Payout {usd(winPayout, true)} = {usd(winStake, true)} stake + {usd(winPayout - winStake, true)} profit
          </p>
          {lostStake > 0 && (
            <p className="mt-0.5">
              Minus {usd(lostStake, true)} on losing bets = net {net >= 0 ? '+' : '-'}{usd(Math.abs(net), true)}
            </p>
          )}
        </div>
      )}
      {done && kind === 'refunded' && claimBtn}
      {done && kind === 'lost' && (
        <>
          {refundClaimable > 0 && claimBtn}
          <Link to="/" className={actionButtonVariants({ tone: 'primary', size: 'lg', block: true })}>
            Try the next rip
          </Link>
        </>
      )}
      {done && kind === 'won' && net > 0 && <ShareWin session={session} profit={net} />}
      {done && <ShareMenu session={session} className="w-full" />}
    </motion.section>
  );
}
