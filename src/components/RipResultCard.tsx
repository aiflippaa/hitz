import { ExternalLink } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import RevealStamp from './RevealStamp';
import SlabReveal from './SlabReveal';
import { fmtSlot, shortAddr, usd } from '@/lib/format';
import type { ParsedRip } from '@/lib/rips/collectorCrypt';
import type { Pack, PulledCard } from '@/lib/types';
import { cn } from '@/lib/utils';

const solscan = (kind: 'tx' | 'account' | 'token', id: string) => `https://solscan.io/${kind}/${id}`;
const price = (n: number) => usd(n, n % 1 !== 0);

/** A parsed mainnet rip rendered as a slab that flips to the real card, plus every extracted field. */
export default function RipResultCard({ rip }: { rip: ParsedRip }) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    setFlipped(false);
    const t = setTimeout(() => setFlipped(true), 450);
    return () => clearTimeout(t);
  }, [rip.memo]);

  const hit = rip.outcome === 'HIT';
  const pack: Pack = { id: rip.memo, name: price(rip.packPriceUsdc), line: rip.packName, price: rip.packPriceUsdc, tier: 'classic' };
  const card: PulledCard = {
    name: rip.card.name,
    set: rip.card.set ?? rip.packName,
    grade: rip.card.grade ?? '',
    serial: shortAddr(rip.card.mint, 6),
    value: rip.cardValueUsd,
    image: rip.card.image,
  };

  const rows: [string, ReactNode][] = [
    ['Ripper', <A href={solscan('account', rip.ripper)}>{shortAddr(rip.ripper, 6)}</A>],
    ['Pack', rip.packType ? <span className="font-mono text-[11px]">{rip.packType}</span> : 'Unknown'],
    ['Pack price', `${price(rip.packPriceUsdc)} USDC`],
    ['Card value', `${usd(rip.cardValueUsd, true)} · ${rip.valueSource === 'buyback_tx' ? 'buyback tx' : 'Collector Crypt API'}`],
    ['Card mint', <A href={solscan('token', rip.card.mint)}>{shortAddr(rip.card.mint, 6)}</A>],
    ['Memo', <span className="break-all font-mono text-[11px]">{rip.memo}</span>],
    ['Pack slot', <span className="tabular-nums">{fmtSlot(rip.slot)} <span className="text-muted-foreground">(fairness)</span></span>],
    ['Opened slot', <span className="tabular-nums">{fmtSlot(rip.openedSlot)}</span>],
    ['Time', rip.timestamp ? new Date(rip.timestamp).toLocaleString() : '—'],
  ];

  return (
    <section className="hitz-card stage-spotlight grid gap-6 p-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-8">
      <div className="relative mx-auto">
        <SlabReveal pack={pack} card={card} outcome={hit ? 'hit' : 'brick'} flipped={flipped} className="h-[336px] w-[210px]" />
        {flipped && (
          <div className="absolute inset-0 grid place-items-center pt-[45%]">
            <RevealStamp kind={hit ? 'hit' : 'brick'} delay={0.9} />
          </div>
        )}
      </div>

      <div className="min-w-0">
        <span className="inline-flex rounded-full border border-hairline bg-surface-sunken px-3 py-1 text-xs font-bold uppercase tracking-[0.12em]">
          {rip.packLabel}
        </span>
        <h2 className="mt-3 font-display text-3xl uppercase leading-[0.95]">{rip.card.name}</h2>
        <p className={cn('mt-3 font-display text-5xl leading-none tabular-nums', hit ? 'text-hit text-glow-hit' : 'text-brick text-glow-brick')}>
          {usd(rip.cardValueUsd, true)}
        </p>
        <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
          {rip.multiple.toFixed(2)}x the {price(rip.packPriceUsdc)} pack · {hit ? 'worth more than the pack' : 'worth less than the pack'}
        </p>

        {rip.flags.length > 0 && (
          <ul role="alert" className="mt-4 flex flex-col gap-1 rounded-2xl border border-chase/40 bg-chase/[0.08] p-3 text-xs text-chase">
            {rip.flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}

        <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 truncate text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex flex-wrap gap-2">
          <TxLink label="Pack" sig={rip.txs.purchase} />
          <TxLink label="Opened" sig={rip.txs.opened} />
          {rip.txs.buyback && <TxLink label="Buyback" sig={rip.txs.buyback} />}
        </div>
      </div>
    </section>
  );
}

function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-4 hover:decoration-foreground">
      {children}
    </a>
  );
}

function TxLink({ label, sig }: { label: string; sig: string }) {
  return (
    <a
      href={solscan('tx', sig)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline bg-surface-raised px-3 text-xs font-semibold transition-colors hover:border-foreground/30"
    >
      {label} tx <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
    </a>
  );
}
