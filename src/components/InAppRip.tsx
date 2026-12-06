import { useCallback, useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import RipDebug from './RipDebug';
import SlabReveal from './SlabReveal';
import { useTestPack } from '@/hooks/useTestPack';
import type { Machine } from '@/lib/ccApi';
import { loadDevMachines } from '@/lib/devMachines';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { shortAddr, usd } from '@/lib/format';
import {
  buyPack,
  fetchRipPacks,
  GachaError,
  loadRipMode,
  openPack,
  RIP_MODES,
  saveRipMode,
  USDC_DEV_FAUCET,
  usdcDevBalance,
  type RipMode,
  type RipPack,
  type RipStage,
} from '@/lib/gacha';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const STAGE_TEXT: Record<RipStage, string> = {
  generating: 'Getting your pack from Collector Crypt…',
  signing: 'Approve the purchase in Solflare…',
  submitting: 'Sending the payment…',
  opening: 'Opening your pack…',
  done: 'Pack opened',
};

/** Fallback only: the resolver also accepts the ripper's first mainnet purchase made on collectorcrypt.com. */
const FALLBACK_URL = RIP_MODES.real.base;

/** LOCKED-state card: buy and open the pack inside HITZ through the Collector Crypt Gacha API. */
export default function InAppRip({ session, watchMsg }: { session: RipSession; watchMsg: string | null }) {
  const { publicKey, signTransaction } = useWallet();
  const { connection } = useConnection();
  const [mode, setMode] = useState<RipMode>(loadRipMode);
  const [stage, setStage] = useState<RipStage | null>(null);
  const [pack, setPack] = useState<RipPack | null>(null);
  const [pendingMemo, setPendingMemo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [debug, setDebug] = useState<unknown>(null);
  // Every dev machine at the market's price is empty: the ripper can retry, buy a cheaper pack, or end the market.
  const [empty, setEmpty] = useState<{ price: number } | null>(null);
  const [ended, setEnded] = useState(false);
  const [cheaperList, setCheaperList] = useState<Machine[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const me = publicKey?.toBase58();
  const wrongWallet = !!me && me !== session.ripper.address;
  const busy = stage !== null && stage !== 'done';
  const price = session.pack.price;

  // Test mode buys from Collector Crypt's DEV environment: use its machine list, not the production one.
  const testPack = useTestPack(session.pack.id, price, session.pack.name, session.pack.category, mode === 'test');
  const substitute = mode === 'test' && testPack.pick?.kind === 'substitute' ? testPack.pick.machine : null;
  const noTestPack = mode === 'test' && testPack.pick?.kind === 'none';
  const packType = substitute ? substitute.code : session.pack.id;

  const open = useCallback(async (memo: string) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError(null);
    setPendingMemo(memo);
    setStage('opening');
    try {
      const p = await openPack(memo, ctl.signal);
      setPack(p);
      setStage('done');
      setPendingMemo(null);
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (e instanceof GachaError && e.debug) setDebug(e.debug);
      setError(e instanceof Error ? e.message : String(e));
      setStage(null);
    }
  }, []);

  // Resume after a refresh: an opened pack shows its card, a paid-but-unopened pack keeps opening.
  useEffect(() => {
    let live = true;
    fetchRipPacks(session.id)
      .then((packs) => {
        if (!live) return;
        const opened = packs.find((p) => p.opened_at && p.card_mint);
        if (opened) {
          setMode(opened.mode);
          setPack(opened);
          setStage('done');
          return;
        }
        const paid = packs.find((p) => p.purchase_sig);
        if (paid) {
          setMode(paid.mode);
          void open(paid.memo);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
      abort.current?.abort();
    };
  }, [session.id, open]);

  // Flip the slab right after the card arrives.
  useEffect(() => {
    if (!pack?.card_mint) return;
    const t = setTimeout(() => setFlipped(true), 350);
    return () => clearTimeout(t);
  }, [pack?.card_mint]);

  // Test mode pays in USDC-Dev on devnet: show the balance so a missing faucet top-up is obvious.
  useEffect(() => {
    if (mode !== 'test' || !me) {
      setBalance(null);
      return;
    }
    let live = true;
    usdcDevBalance(connection, me)
      .then((b) => live && setBalance(b))
      .catch(() => live && setBalance(null));
    return () => {
      live = false;
    };
  }, [mode, me, connection, stage]);

  const pickMode = (m: RipMode) => {
    setMode(m);
    saveRipMode(m);
    setError(null);
    setDebug(null);
  };

  const rip = async (cheaperCode?: string) => {
    if (!me || !signTransaction) return;
    setError(null);
    setDebug(null);
    setEmpty(null);
    setEnded(false);
    try {
      const memo = await buyPack({
        rip: session.id,
        mode,
        packType: cheaperCode ?? packType,
        cheaper: !!cheaperCode,
        player: me,
        signTransaction,
        onDebug: (d) => d && setDebug(d),
        onStage: (s, m) => {
          setStage(s);
          if (m) setPendingMemo(m);
        },
      });
      await open(memo);
    } catch (e) {
      setStage(null);
      // Already paid (e.g. a second tab): open that pack instead.
      if (e instanceof GachaError && e.memo && /already been bought/i.test(e.message)) {
        void open(e.memo);
        return;
      }
      if (e instanceof GachaError && e.debug) setDebug(e.debug);
      if (e instanceof GachaError && e.code === 'MACHINES_EMPTY') {
        setEmpty({ price });
        void loadDevMachines(true)
          .then((l) => setCheaperList(l.filter((m) => m.price < price && (m.stock === undefined || m.stock > 0)).sort((a, b) => b.price - a.price)))
          .catch(() => setCheaperList([]));
        return;
      }
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const lowBalance = mode === 'test' && balance != null && balance < price;

  // ───────── Revealed ─────────
  if (pack?.card_mint) {
    return (
      <section className="hitz-card flex flex-col items-center gap-4 p-5 text-center">
        <ModeLabel mode={pack.mode} />
        <SlabReveal
          pack={session.pack}
          flipped={flipped}
          card={{
            name: pack.card_name ?? 'Card',
            set: session.pack.name,
            grade: pack.card_grade ?? '',
            serial: pack.card_cert ?? '',
            value: pack.insured_value ?? 0,
            image: pack.card_image ?? undefined,
            mint: pack.card_mint,
          }}
        />
        <div>
          <h2 className="font-display text-3xl uppercase leading-none">{pack.card_name}</h2>
          <p className="mt-2 text-xs text-muted-foreground">
            {[pack.rarity, pack.card_grade, pack.insured_value != null && `Insured ${usd(pack.insured_value)}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        {/* Settlement steps (Card detected → Reading value → Settling onchain → Settled) live in the stage above. */}
        <p className="text-xs text-muted-foreground">{watchMsg ?? 'Pack opened. Watch the steps above while the market settles onchain.'}</p>
      </section>
    );
  }

  // ───────── Buy & open ─────────
  return (
    <section className="hitz-card border-chase/50 p-5 text-center shadow-glow-chase">
      <p className="kicker text-chase">Market locked</p>
      <h2 className="mt-2 font-display text-5xl uppercase leading-none">Go rip now</h2>

      <div role="radiogroup" aria-label="Rip mode" className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-1 rounded-2xl border border-hairline bg-surface-sunken p-1">
        {(['test', 'real'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={busy || !!pendingMemo}
            onClick={() => pickMode(m)}
            className={cn(
              'min-h-[44px] rounded-xl text-sm font-bold uppercase tracking-[0.08em] transition-colors duration-200 ease-hitz disabled:opacity-60',
              mode === m ? (m === 'test' ? 'bg-chase text-chase-foreground' : 'bg-hit text-hit-foreground') : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {RIP_MODES[m].short}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <ModeLabel mode={mode} />
      </div>

      <p className="mx-auto mt-3 max-w-[40ch] text-sm text-muted-foreground">
        {session.pack.name} · {usd(price, price % 1 !== 0)}. Bought and opened here with the wallet that went live ({shortAddr(session.ripper.address, 4)}).
      </p>

      {mode === 'test' && testPack.status === 'loading' && (
        <p className="mx-auto mt-3 max-w-[42ch] text-xs text-muted-foreground">Checking Test mode packs on dev-gacha…</p>
      )}
      {mode === 'test' && testPack.status === 'error' && (
        <p role="alert" className="mx-auto mt-3 max-w-[42ch] rounded-xl border border-brick/40 bg-brick/[0.08] px-3 py-2 text-xs text-brick">
          Could not load the Test mode pack list: {testPack.error}
        </p>
      )}
      {substitute && (
        <p role="status" className="mx-auto mt-3 max-w-[42ch] rounded-xl border border-chase/40 bg-chase/[0.08] px-3 py-2 text-xs text-chase">
          Not available in Test mode: {session.pack.name} ({session.pack.id}). Using {substitute.name} ({substitute.code}) at the same {usd(price, price % 1 !== 0)} price.
        </p>
      )}
      {noTestPack && testPack.pick?.kind === 'none' && (
        <p role="alert" className="mx-auto mt-3 max-w-[42ch] rounded-xl border border-brick/40 bg-brick/[0.08] px-3 py-2 text-xs text-brick">
          Not available in Test mode. {testPack.pick.reason}
        </p>
      )}

      {mode === 'test' && (
        <p className={cn('mx-auto mt-3 max-w-[42ch] rounded-xl border px-3 py-2 text-xs', lowBalance ? 'border-brick/40 bg-brick/[0.08] text-brick' : 'border-hairline bg-surface-sunken text-muted-foreground')}>
          Pays {usd(price, price % 1 !== 0)} in USDC-Dev (packs){balance != null ? ` · you have ${usd(balance, true)}` : ''}. Separate from your Test USDC (bets). No network switching.{' '}
          <a href={USDC_DEV_FAUCET} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4">
            Get USDC-Dev (faucet)
          </a>
        </p>
      )}
      {mode === 'real' && (
        <p className="mx-auto mt-3 max-w-[42ch] rounded-xl border border-hit/40 bg-hit/[0.08] px-3 py-2 text-xs font-semibold text-hit">
          Real rip — switch Solflare to Mainnet to buy. Pays {usd(price, price % 1 !== 0)} in real USDC; switch back to Devnet afterwards.
        </p>
      )}
      {wrongWallet && (
        <p role="alert" className="mx-auto mt-3 max-w-[42ch] rounded-xl border border-brick/40 bg-brick/[0.08] px-3 py-2 text-xs text-brick">
          Connected wallet {shortAddr(me!, 4)} is not the ripper. Switch Solflare to {shortAddr(session.ripper.address, 4)}.
        </p>
      )}

      {pendingMemo && !busy ? (
        <button type="button" onClick={() => void open(pendingMemo)} className={cn(actionButtonVariants({ tone: 'chase', size: 'xl', block: true }), 'mt-4')}>
          Open pack
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void rip()}
          disabled={busy || !me || !signTransaction || wrongWallet || lowBalance || noTestPack || ended || (mode === 'test' && testPack.status === 'loading')}
          className={cn(actionButtonVariants({ tone: mode === 'test' ? 'chase' : 'hit', size: 'xl', block: true }), 'mt-4')}
        >
          {busy ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" /> {stage === 'signing' ? 'Confirm in Solflare' : 'Ripping…'}
            </>
          ) : (
            `Rip ${mode === 'test' ? 'test pack' : 'pack'} · ${usd(price, price % 1 !== 0)}`
          )}
        </button>
      )}

      {stage && stage !== 'done' && (
        <p aria-live="polite" className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          {STAGE_TEXT[stage]}
        </p>
      )}
      {empty && !ended && (
        <div role="alert" className="mt-3 rounded-2xl border border-chase/40 bg-chase/[0.08] p-4 text-left">
          <p className="font-display text-xl uppercase leading-none">No test packs available at {usd(empty.price, empty.price % 1 !== 0)} right now</p>
          <p className="mt-2 text-xs text-muted-foreground">Every dev machine at this price is empty. Nothing was charged.</p>
          <div className="mt-3 grid gap-2">
            <button type="button" onClick={() => void rip()} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              Try again
            </button>
            {cheaperList.slice(0, 3).map((m) => (
              <button key={m.code} type="button" onClick={() => void rip(m.code)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                Buy {m.name} · {usd(m.price, m.price % 1 !== 0)} instead
              </button>
            ))}
            <button type="button" onClick={() => setEnded(true)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              End this market
            </button>
          </div>
          {cheaperList.length > 0 && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              A cheaper pack can&apos;t settle this {usd(price, price % 1 !== 0)} market, so its bets refund about 15 minutes after the lock.
            </p>
          )}
        </div>
      )}
      {ended && (
        <p role="status" className="mt-3 rounded-2xl border border-hairline bg-surface-sunken p-3 text-sm">
          Market ended. No pack will be bought, so every bet refunds automatically about 15 minutes after the lock.{' '}
          <button type="button" onClick={() => setEnded(false)} className="font-bold underline underline-offset-4">
            Undo
          </button>
        </p>
      )}
      {error && (
        <div role="alert" className="mt-3 rounded-2xl border border-brick/40 bg-brick/[0.08] p-3 text-sm text-brick">
          <p>{error}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void rip()} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              Try again
            </button>
            <Link to="/funds" className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              Get test funds
            </Link>
          </div>
        </div>
      )}
      {debug != null && <RipDebug debug={debug} />}

      <p className="mt-4 text-[11px] text-muted-foreground">
        {watchMsg ?? 'Refund after 15 minutes with no pack bought.'}{' '}
        <a href={FALLBACK_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-4">
          Open Collector Crypt <ExternalLink className="h-3 w-3" />
        </a>{' '}
        (fallback, mainnet)
      </p>
    </section>
  );
}

function ModeLabel({ mode }: { mode: RipMode }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em]',
        mode === 'test' ? 'border-chase/40 bg-chase/[0.08] text-chase' : 'border-hit/40 bg-hit/[0.08] text-hit',
      )}
    >
      {RIP_MODES[mode].label}
    </span>
  );
}
