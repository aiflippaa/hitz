import { useEffect, useState } from 'react';
import ActionButton from './ActionButton';
import FundsPanel from './FundsPanel';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

const KEY = 'hitz.onboarded.v1';
const STEPS = [
  { n: '1', title: 'Call it', body: 'Pick HIT (the pulled card is worth more than the pack) or BRICK (less) before the timer ends. Chase YES/NO is a second call on a bigger card.' },
  { n: '2', title: 'Lock', body: 'At 0:00 the ripper locks the market onchain. Betting stops for everyone, so nobody can bet after seeing the pull.' },
  { n: '3', title: 'Settle', body: 'The ripper opens a real pack. Its buyback value settles the market onchain and winners claim. If nothing happens, bets refund.' },
];

/** First visit only: a dismissible 3-step "How to play" sheet, then the "Get test funds" screen. */
export default function FirstVisit() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<'how' | 'funds'>('how');

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setOpen(true);
    } catch {
      /* private mode: skip onboarding */
    }
  }, []);

  const close = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <SheetContent side="bottom" className="mx-auto max-h-[92vh] max-w-md overflow-y-auto rounded-t-3xl">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-3xl uppercase leading-none">{page === 'how' ? 'How to play' : 'Get test funds'}</SheetTitle>
          <SheetDescription>{page === 'how' ? 'Three steps. Takes a minute.' : 'Free devnet money, no real value.'}</SheetDescription>
        </SheetHeader>
        {page === 'how' ? (
          <div className="mt-4 flex flex-col gap-3">
            {STEPS.map((s) => (
              <div key={s.n} className="hitz-card flex gap-3 p-4">
                <span className="font-display text-4xl leading-none text-chase">{s.n}</span>
                <div>
                  <p className="font-display text-xl uppercase leading-none">{s.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
                </div>
              </div>
            ))}
            <ActionButton tone="primary" size="lg" block onClick={() => setPage('funds')}>
              Next: get test funds
            </ActionButton>
            <button type="button" onClick={close} className="min-h-[44px] text-sm font-semibold text-muted-foreground underline underline-offset-4">
              Skip for now
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <FundsPanel onDone={close} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
