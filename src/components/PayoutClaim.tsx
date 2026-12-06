import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import ActionButton from './ActionButton';
import ShareWin from './ShareWin';
import { playCash } from '@/lib/sound';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useHitz } from '@/hooks/useHitz';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { usd } from '@/lib/format';
import { failureToast } from '@/lib/failure';
import { buildPositions, summarize } from '@/lib/positions';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/** After the reveal: the viewer's payout counts up, then CLAIM appears. */
export default function PayoutClaim({ session, ready }: { session: RipSession; ready: boolean }) {
  const { bets, claimSession } = useHitz();
  const { toast } = useToast();
  const positions = useMemo(() => buildPositions(bets.filter((b) => b.sessionId === session.id), [session]), [bets, session]);
  const { staked, payout, claimable } = summarize(positions);
  const shown = useAnimatedNumber(ready ? payout : 0, { from: 0, duration: 1300 });

  if (!positions.length || !ready) return null;

  const allRefund = positions.every((p) => p.state === 'REFUND');
  const tone = allRefund ? 'refund' : payout > 0 ? 'win' : 'loss';
  const done = Math.abs(shown - payout) < 0.005;
  const claimedAll = claimable === 0 && payout > 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
      className={cn(
        'hitz-card p-5 text-center',
        tone === 'win' && 'border-hit/50 shadow-glow-hit',
        tone === 'loss' && 'border-brick/30',
      )}
    >
      <p className="kicker">{tone === 'refund' ? 'Refund' : 'Your payout'}</p>
      <p
        className={cn(
          'mt-2 font-display text-6xl leading-none tabular-nums',
          tone === 'win' ? 'text-hit text-glow-hit' : tone === 'loss' ? 'text-brick' : 'text-foreground',
        )}
      >
        {usd(shown, true)}
      </p>
      <p className="mt-2 text-xs tabular-nums text-muted-foreground">
        Staked {usd(staked, true)}
        {tone === 'win' && payout > staked && ` · profit ${usd(payout - staked, true)}`}
        {tone === 'loss' && ' · better luck next rip'}
      </p>

      <AnimatePresence>
        {done && (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 340, damping: 22 }} className="mt-5">
            {claimable > 0 ? (
              <ActionButton
                tone="hit"
                size="xl"
                block
                onClick={() => {
                  void claimSession(session.id).then((res) => {
                    if (res.ok) {
                      playCash();
                      toast({ title: `Claimed ${usd(res.amount, true)}`, description: 'Sent to your test USDC balance.' });
                    } else {
                      toast(failureToast('Claim', res.error, 'Your payout is safe onchain. Tap Claim to try again.'));
                    }
                  });
                }}
              >
                Claim {usd(claimable, true)}
              </ActionButton>
            ) : claimedAll ? (
              <div className="inline-flex h-14 items-center gap-2 rounded-2xl border border-hit/40 px-5 font-display text-xl uppercase text-hit">
                <Check className="h-5 w-5" strokeWidth={3} /> Claimed
              </div>
            ) : (
              <Link to="/" className={actionButtonVariants({ tone: 'ghost', size: 'lg', block: true })}>
                Find the next rip
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {done && tone === 'win' && payout > staked && <ShareWin session={session} profit={payout - staked} />}
    </motion.section>
  );
}
