import { Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useLockSignature } from '@/hooks/useLockSignature';
import { fmtSlot, fmtTimeLocal, fmtTimeUtc, shortAddr } from '@/lib/format';
import type { RipSession } from '@/lib/types';

/** The lock always lands on devnet (the HITZ program). The rip is devnet in Test mode and mainnet in Real mode. */
const tx = (sig: string, devnet: boolean) => `https://solscan.io/tx/${sig}${devnet ? '?cluster=devnet' : ''}`;
const block = (slot: number, devnet: boolean) => `https://solscan.io/block/${slot}${devnet ? '?cluster=devnet' : ''}`;

function Row({ label, value, href, copy }: { label: string; value: string; href?: string; copy?: string }) {
  const { toast } = useToast();
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-xs font-semibold tabular-nums">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 truncate underline-offset-4 hover:underline">
            {value}
            <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
          </a>
        ) : (
          <span className="truncate text-muted-foreground">{value}</span>
        )}
        {copy && (
          <button
            type="button"
            aria-label={`Copy ${label}`}
            onClick={() => {
              navigator.clipboard.writeText(copy).then(
                () => toast({ title: `${label} copied` }),
                () => toast({ title: 'Copy failed', variant: 'destructive' }),
              );
            }}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        )}
      </dd>
    </div>
  );
}

/** A blockTime, shown in the viewer's local time with the UTC time underneath. */
function TimeRow({ label, ms }: { label: string; ms?: number }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-right text-xs font-semibold tabular-nums">
        {ms ? (
          <>
            <span className="block">
              {fmtTimeLocal(ms)} <span className="font-normal text-muted-foreground">local</span>
            </span>
            <span className="block font-normal text-muted-foreground">{fmtTimeUtc(ms)}</span>
          </>
        ) : (
          <span className="text-muted-foreground">Pending</span>
        )}
      </dd>
    </div>
  );
}

/**
 * Onchain proof. Every value is a real signature or slot linked to Solscan, or reads "Pending".
 * Three transactions: the devnet lock, the pack purchase (carries the Collector Crypt memo), and the card transfer.
 */
export default function ChainProof({ session }: { session: RipSession }) {
  const r = session.result;
  const test = r?.ripMode === 'test';
  // Test rips: purchase + card transfer on DEVNET. Real rips: MAINNET. Lock and resolve are always devnet (HITZ program).
  const net = test ? 'DEVNET' : 'MAINNET';
  const delta = r && session.lockedAt ? ((r.ripAt - session.lockedAt) / 1000).toFixed(1) : null;
  const { sig: lockSig, looking } = useLockSignature(session.id, session.lockSlot, session.lockTx);
  const sig = (s?: string) => (s ? shortAddr(s, 6) : 'Pending');
  const slot = (n?: number) => (n ? fmtSlot(n) : 'Pending');

  return (
    <section className="hitz-card p-4">
      <header className="mb-1 flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-hit" />
        <h3 className="font-display text-xl uppercase leading-none">Chain proof</h3>
        {r?.ripMode && (
          <span className="rounded-full border border-chase/40 bg-chase/[0.08] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-chase">
            {test ? 'Test rip · DEVNET' : 'Real rip · MAINNET'}
          </span>
        )}
      </header>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Betting locks onchain before the pack is bought. The market settles on the first pack the ripper paid for after the lock time, identified by its Collector Crypt memo.
      </p>
      <dl className="mt-2 divide-y divide-hairline">
        <Row
          label="Lock tx · DEVNET"
          value={lockSig ? shortAddr(lockSig, 6) : session.lockSlot && looking ? 'Looking up…' : 'Pending'}
          href={lockSig ? tx(lockSig, true) : undefined}
          copy={lockSig}
        />
        <Row label="Lock slot · DEVNET" value={slot(session.lockSlot)} href={session.lockSlot ? block(session.lockSlot, true) : undefined} />
        <TimeRow label="Lock time · DEVNET" ms={session.lockedAt || undefined} />
        <Row label={`Purchase tx · ${net}`} value={r && !r.purchaseTx ? 'Not recorded' : sig(r?.purchaseTx)} href={r?.purchaseTx ? tx(r.purchaseTx, test) : undefined} copy={r?.purchaseTx} />
        {r?.memo && <Row label="Memo" value={r.memo.length > 22 ? `${r.memo.slice(0, 10)}…${r.memo.slice(-8)}` : r.memo} copy={r.memo} />}
        <Row label={`Card transfer tx · ${net}`} value={sig(r?.ripTx)} href={r?.ripTx ? tx(r.ripTx, test) : undefined} copy={r?.ripTx} />
        <Row label={`Rip slot · ${net}`} value={slot(r?.ripSlot)} href={r?.ripSlot ? block(r.ripSlot, test) : undefined} />
        <TimeRow label={`Rip time · ${net}`} ms={r?.cardLoaded ? r.ripAt : undefined} />
        <Row label="Resolve tx · DEVNET" value={sig(r?.resolveTx)} href={r?.resolveTx ? tx(r.resolveTx, true) : undefined} copy={r?.resolveTx} />
        {r?.buybackTx && <Row label={`Buyback tx · ${net}`} value={sig(r.buybackTx)} href={tx(r.buybackTx, test)} copy={r.buybackTx} />}
        {delta && Number(delta) > 0 && <Row label="Rip landed" value={`+${delta}s after lock`} />}
      </dl>
      {r?.flags && r.flags.length > 0 && (
        <ul role="alert" className="mt-3 flex flex-col gap-1 rounded-2xl border border-chase/40 bg-chase/[0.08] p-3 text-xs text-chase">
          {r.flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Pack and card data come from the Collector Crypt Gacha API for speed. The signatures and slots above are onchain; where the two disagree, the chain is used.
      </p>
    </section>
  );
}
