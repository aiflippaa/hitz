import { Eye, Loader2, Radio, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import RipErrorNotice from '@/components/RipErrorNotice';
import RipFixtureTest, { type FixtureState } from '@/components/RipFixtureTest';
import RipResultCard from '@/components/RipResultCard';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { fmtSlot, usd } from '@/lib/format';
import {
  findRecentRips,
  getMainnetSlot,
  getRipResult,
  isAddress,
  isSignature,
  watchRipper,
  type ParsedRip,
  type PurchasePart,
  type WatchStatus,
} from '@/lib/rips/collectorCrypt';
import { RipError, toRipError } from '@/lib/rips/errors';
import { RIP_FIXTURES, runFixture } from '@/lib/rips/fixtures';
import { HELIUS_RPC_DEVNET, HELIUS_RPC_MAINNET } from '@/lib/rips/rpc';
import { cn } from '@/lib/utils';

type Mode = 'signature' | 'wallet' | 'invalid' | 'empty';
const modeOf = (v: string): Mode => (!v ? 'empty' : isSignature(v) ? 'signature' : isAddress(v) ? 'wallet' : 'invalid');

const DevRips = () => {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [rip, setRip] = useState<ParsedRip | null>(null);
  const [error, setError] = useState<RipError | null>(null);
  const [recent, setRecent] = useState<{ wallet: string; list: PurchasePart[] } | null>(null);
  const [activeSig, setActiveSig] = useState<string | null>(null);

  const [watch, setWatch] = useState<{ wallet: string; afterSlot: number; status: WatchStatus | null } | null>(null);
  const stopWatchRef = useRef<(() => void) | null>(null);

  const [fixtures, setFixtures] = useState<Record<string, FixtureState>>({});
  const fixturesBusy = Object.values(fixtures).some((f) => f.status === 'running');

  const value = input.trim();
  const mode = modeOf(value);

  const stopWatch = useCallback(() => {
    stopWatchRef.current?.();
    stopWatchRef.current = null;
    setWatch(null);
  }, []);
  useEffect(() => () => stopWatchRef.current?.(), []);

  const parseSig = async (sig: string) => {
    setBusy(true);
    setError(null);
    setActiveSig(sig);
    try {
      setRip(await getRipResult(sig));
    } catch (e) {
      setRip(null);
      setError(toRipError(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    stopWatch();
    setRip(null);
    setError(null);
    setRecent(null);
    if (mode === 'signature') return parseSig(value);
    if (mode !== 'wallet') {
      setError(new RipError('BAD_INPUT', 'Paste a transaction signature (87–88 characters) or a wallet address (32–44 characters).'));
      return;
    }
    setBusy(true);
    try {
      const list = await findRecentRips(value);
      setRecent({ wallet: value, list });
      if (!list.length) {
        setError(new RipError('NOT_A_RIP', 'No Collector Crypt pack purchases in this wallet’s last 100 transactions.'));
        setBusy(false);
        return;
      }
      await parseSig(list[0].signature);
    } catch (err) {
      setError(toRipError(err));
      setBusy(false);
    }
  };

  const startWatch = async (wallet: string) => {
    stopWatch();
    setError(null);
    setRip(null);
    try {
      const afterSlot = await getMainnetSlot();
      setWatch({ wallet, afterSlot, status: null });
      stopWatchRef.current = watchRipper(
        wallet,
        afterSlot,
        (r) => {
          setRip(r);
          setActiveSig(r.txs.purchase);
          setWatch((w) => (w ? { ...w, status: { stage: 'valuing', message: `Detected at slot ${fmtSlot(r.slot)}. Watch finished.` } } : w));
          stopWatchRef.current = null;
        },
        {
          onStatus: (status) => setWatch((w) => (w ? { ...w, status } : w)),
          onError: (err) => {
            setError(err);
            if (err.code !== 'RPC_FAILED') {
              stopWatchRef.current = null;
              setWatch(null);
            }
          },
        },
      );
    } catch (err) {
      setError(toRipError(err));
    }
  };

  const runOne = async (id: string) => {
    const fx = RIP_FIXTURES.find((f) => f.id === id);
    if (!fx) return;
    setFixtures((s) => ({ ...s, [id]: { status: 'running' } }));
    const run = await runFixture(fx);
    setFixtures((s) => ({ ...s, [id]: { status: 'done', run } }));
  };

  // Sequential so we stay under Helius rate limits.
  const runAll = async () => {
    for (const fx of RIP_FIXTURES) await runOne(fx.id);
  };

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="kicker">Dev tools</p>
        <h1 className="mt-2 font-display text-5xl uppercase leading-none md:text-6xl">Rip parser</h1>
        <p className="mt-3 max-w-[56ch] text-[15px] text-muted-foreground">
          Reads Collector Crypt rips from mainnet. Paste any rip transaction (pack, opened or buyback) or a ripper’s wallet.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <RpcPill label="Mainnet RPC" ok={!!HELIUS_RPC_MAINNET} />
          <RpcPill label="Devnet RPC" ok={!!HELIUS_RPC_DEVNET} />
        </div>
      </header>

      {/* Lookup */}
      <section className="flex flex-col gap-4">
        <form onSubmit={submit} className="hitz-card flex flex-col gap-3 p-4">
          <label htmlFor="rip-input" className="kicker">
            Signature or wallet
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="rip-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="5xY… signature or H6n2… wallet"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-12 min-w-0 flex-1 rounded-2xl border border-hairline bg-surface-sunken px-4 font-mono text-[16px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/40"
            />
            <button type="submit" disabled={busy || mode === 'empty'} className={actionButtonVariants({ tone: 'hit', size: 'md' })}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Parse'}
            </button>
          </div>
          <p className={cn('text-xs', mode === 'invalid' ? 'text-brick' : 'text-muted-foreground')}>
            {mode === 'signature' && 'Looks like a transaction signature.'}
            {mode === 'wallet' && 'Looks like a wallet: shows its latest rip, and you can watch for the next one.'}
            {mode === 'invalid' && 'Not a valid signature or wallet address.'}
            {mode === 'empty' && 'Tip: the built-in tests below use real rips.'}
          </p>
        </form>

        {recent && (
          <div className="hitz-card flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="kicker">Recent rips · {recent.list.length}</p>
              {watch?.wallet === recent.wallet ? (
                <button type="button" onClick={stopWatch} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                  <Square className="h-3.5 w-3.5" /> Stop watching
                </button>
              ) : (
                <button type="button" onClick={() => startWatch(recent.wallet)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                  <Eye className="h-4 w-4" /> Watch for next rip
                </button>
              )}
            </div>
            {recent.list.length > 0 && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                {recent.list.map((p) => (
                  <button
                    key={p.signature}
                    type="button"
                    onClick={() => parseSig(p.signature)}
                    disabled={busy}
                    className={cn(
                      'shrink-0 rounded-2xl border px-3 py-2 text-left transition-colors',
                      activeSig === p.signature ? 'border-foreground bg-surface-raised' : 'border-hairline bg-surface-sunken hover:border-foreground/30',
                    )}
                  >
                    <span className="block text-sm font-semibold">
                      {usd(p.priceUsdc, p.priceUsdc % 1 !== 0)} pack
                    </span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground">
                      slot {fmtSlot(p.slot)}
                      {p.timestamp ? ` · ${new Date(p.timestamp).toLocaleDateString()}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {watch && (
          <div className="hitz-card flex items-start gap-3 border-chase/40 p-4">
            <Radio className="mt-0.5 h-5 w-5 shrink-0 animate-pulse text-chase" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold">Watching from slot {fmtSlot(watch.afterSlot)}</p>
              <p className="mt-0.5 text-muted-foreground">{watch.status?.message ?? 'Starting…'}</p>
              <p className="mt-1 text-xs text-muted-foreground/80">Rips at or before this slot are ignored. Open a pack on Collector Crypt now.</p>
            </div>
          </div>
        )}

        {error && <RipErrorNotice error={error} />}
        {busy && !rip && (
          <div className="hitz-card flex items-center gap-3 p-5 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Reading the rip from mainnet…
          </div>
        )}
        {rip && <RipResultCard rip={rip} />}
      </section>

      {/* Built-in tests */}
      <section className="flex flex-col gap-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl uppercase leading-none">Built-in tests</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">Two real rips. Each runs from all three transactions and checks the fairness rule.</p>
          </div>
          <button type="button" onClick={runAll} disabled={fixturesBusy} className={actionButtonVariants({ tone: 'primary', size: 'md' })}>
            {fixturesBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Run both'}
          </button>
        </header>
        {RIP_FIXTURES.map((fx) => (
          <RipFixtureTest
            key={fx.id}
            fixture={fx}
            state={fixtures[fx.id] ?? { status: 'idle' }}
            onRun={() => runOne(fx.id)}
            disabled={fixturesBusy}
          />
        ))}
      </section>
    </div>
  );
};

function RpcPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
        ok ? 'border-hit/40 text-hit' : 'border-brick/40 text-brick',
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', ok ? 'bg-hit' : 'bg-brick')} />
      {label} {ok ? 'set' : 'missing'}
    </span>
  );
}

export default DevRips;
