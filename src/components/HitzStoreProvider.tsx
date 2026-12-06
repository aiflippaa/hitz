import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import type { Transaction } from '@solana/web3.js';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  claimIx,
  createRipIx,
  faucetIx,
  fetchSnapshot,
  fetchUsdcBalance,
  lockRipIx,
  placeBetIxs,
  programId,
  sendIxs,
  sideOf,
  txErrorMessage,
  type ChainSnapshot,
  type TxSigner,
} from '@/lib/chain';
import { useMachines } from '@/hooks/useMachines';
import { HITZ_CONFIG } from '@/lib/config';
import { shortAddr } from '@/lib/format';
import { HitzStoreContext, type ClaimResult, type HitzStore } from '@/lib/hitzStoreContext';
import { listAutoMarkets, type AutoMarket } from '@/lib/autoMarkets';
import { buildPositions, isClaimable } from '@/lib/positions';
import { syncIndexer, syncResolver } from '@/lib/serverSync';
import { sessionFromChain, statsFromConfig } from '@/lib/sessions';
import { fetchSettledRips, type SettledRipRow } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { fetchTimers, setMarketTimer } from '@/lib/timers';
import { rememberStream, streamMemoIx } from '@/lib/streams';
import type { Bet, BetEvent, RipSession, Side } from '@/lib/types';

/** Indexed bet row (public read-only table written by hitz-indexer). */
interface IndexedBet {
  signature: string;
  idx: number;
  rip: string;
  wallet: string;
  side: Side;
  amount: number;
  placed_at: string;
}

const POLL_MS = 6_000;
const REVEAL_MS = 2_200;
const CLAIMS_PER_TX = 4;

/**
 * Market store backed by the deployed devnet program. Rips, markets, pools and bets are program
 * accounts; the bet feed and settled-rip records come from the server indexer/resolver.
 * Every device reads the same chain state, so markets are shared live.
 */
export default function HitzStoreProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const { publicKey, signTransaction, sendTransaction } = useWallet();
  const me = publicKey?.toBase58();
  // Pack names and art come from /api/machines; rebuild sessions when that list loads or refreshes.
  const { machines } = useMachines();

  const [snap, setSnap] = useState<ChainSnapshot | null>(null);
  const [settled, setSettled] = useState<Map<string, SettledRipRow>>(new Map());
  const [feedRows, setFeedRows] = useState<IndexedBet[]>([]);
  const [lockSigs, setLockSigs] = useState<Map<string, string>>(new Map());
  const [balance, setBalance] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [timers, setTimers] = useState<Map<string, number>>(new Map());
  const [autos, setAutos] = useState<Map<string, AutoMarket>>(new Map());
  const timerAsks = useRef<Map<string, number>>(new Map());
  const [now, setNow] = useState(() => Date.now());
  const [revealUntil, setRevealUntil] = useState<Record<string, number>>({});
  const prevStatus = useRef<Map<string, string>>(new Map());
  const busy = useRef(false);
  const again = useRef(false);

  // ───────── Reads ─────────
  const load = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const s = await fetchSnapshot(connection);
      setSnap(s);
      setLoadError(null);

      // Betting timers (off-chain). Ask for open rips we don't know yet, a few times at most.
      const missing = s.rips.filter((r) => r.status === 'Open' && (timerAsks.current.get(r.address) ?? 0) < 5 && !timers.has(r.address)).map((r) => r.address);
      if (missing.length) {
        missing.forEach((id) => timerAsks.current.set(id, (timerAsks.current.get(id) ?? 0) + 1));
        void fetchTimers(missing)
          .then((t) => t.size && setTimers((prev) => new Map([...prev, ...t])))
          .catch(() => undefined);
      }

      // Rips that just resolved while this page was open play the reveal first.
      const fresh: Record<string, number> = {};
      for (const r of s.rips) {
        const before = prevStatus.current.get(r.address);
        if (before === 'Locked' && r.status === 'Resolved' && !r.refundMode) fresh[r.address] = Date.now() + REVEAL_MS;
        prevStatus.current.set(r.address, r.status);
      }
      if (Object.keys(fresh).length) setRevealUntil((prev) => ({ ...prev, ...fresh }));

      const resolved = s.rips.filter((r) => r.status === 'Resolved' && !r.refundMode).map((r) => r.address);
      const [rec, feed, rips, autoList] = await Promise.all([
        fetchSettledRips(resolved).catch(() => null),
        supabase
          .from('bets')
          .select('signature,idx,rip,wallet,side,amount,placed_at')
          .order('placed_at', { ascending: false })
          .limit(1000),
        supabase.from('rips').select('rip,lock_sig').not('lock_sig', 'is', null),
        listAutoMarkets().catch(() => null),
      ]);
      if (autoList) setAutos(autoList);
      if (rec) setSettled(rec);
      if (!feed.error) setFeedRows((feed.data ?? []) as IndexedBet[]);
      if (!rips.error) setLockSigs(new Map((rips.data ?? []).map((r: { rip: string; lock_sig: string }) => [r.rip, r.lock_sig])));

      // Locked rips are waiting on the server; nudge it (throttled client + server side).
      if (s.rips.some((r) => r.status === 'Locked')) void syncResolver();
      if (resolved.some((id) => !rec?.has(id))) void syncResolver();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void load();
      }
    }
    // timers is read only to skip rips already known; the ask counter bounds repeat requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection]);

  const loadBalance = useCallback(async () => {
    if (!publicKey) {
      setBalance(0);
      return;
    }
    setBalance(await fetchUsdcBalance(connection, publicKey));
  }, [connection, publicKey]);

  const refresh = useCallback(() => {
    void load();
    void loadBalance();
  }, [load, loadBalance]);

  // Initial load, polling, program log subscription and indexed-table realtime.
  useEffect(() => {
    void load();
    void syncIndexer();
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
        void syncIndexer();
      }
    }, POLL_MS);
    let debounce = 0;
    const kick = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => void load(), 400);
    };
    let subId: number | null = null;
    try {
      subId = connection.onLogs(programId, kick, 'confirmed');
    } catch {
      subId = null;
    }
    const channel = supabase
      .channel('hitz-chain')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bets' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rips' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settled_rips' }, kick)
      .subscribe();
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(debounce);
      if (subId !== null) void connection.removeOnLogsListener(subId).catch(() => undefined);
      void supabase.removeChannel(channel);
    };
  }, [connection, load]);

  useEffect(() => {
    void loadBalance();
  }, [loadBalance]);

  // Ticks only while a reveal is playing.
  const revealing = Object.values(revealUntil).some((t) => t > now);
  useEffect(() => {
    if (!revealing) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [revealing]);

  // ───────── Derived ─────────
  const sessions = useMemo<RipSession[]>(() => {
    if (!snap) return [];
    // Auto markets count for the human creator, not the server wallet that signs them.
    const ripsBy = new Map<string, number>();
    snap.rips.forEach((r) => {
      const who = autos.get(r.address)?.creator ?? r.ripper;
      ripsBy.set(who, (ripsBy.get(who) ?? 0) + 1);
    });
    const feedBy = new Map<string, IndexedBet[]>();
    feedRows.forEach((f) => feedBy.set(f.rip, [...(feedBy.get(f.rip) ?? []), f]));
    const betsBy = new Map<string, Set<string>>();
    snap.bets.forEach((b) => {
      const m = snap.markets.get(b.market);
      if (!m) return;
      const set = betsBy.get(m.rip) ?? new Set<string>();
      set.add(b.user);
      betsBy.set(m.rip, set);
    });

    return [...snap.rips]
      .sort((a, b) => b.id - a.id)
      .map((rip) => {
        const indexed = feedBy.get(rip.address) ?? [];
        let feed: BetEvent[] = indexed.slice(0, HITZ_CONFIG.feedCap).map((f) => ({
          id: `${f.signature}:${f.idx}`,
          name: f.wallet === me ? 'You' : shortAddr(f.wallet, 4),
          address: f.wallet,
          side: f.side,
          amount: Number(f.amount),
          at: Date.parse(f.placed_at),
          mine: f.wallet === me,
        }));
        // Indexer not caught up yet: fall back to the Bet accounts (one per wallet + side).
        if (!feed.length) {
          feed = snap.bets
            .filter((b) => snap.markets.get(b.market)?.rip === rip.address)
            .map((b) => {
              const kind = snap.markets.get(b.market)!.kind;
              return {
                id: b.address,
                name: b.user === me ? 'You' : shortAddr(b.user, 4),
                address: b.user,
                side: sideOf(kind, b.side),
                amount: b.amount,
                at: rip.createdAt,
                mine: b.user === me,
              };
            });
        }
        return sessionFromChain({
          rip,
          hit: snap.markets.get(rip.hitBrickMarket),
          chase: snap.markets.get(rip.chaseMarket),
          ripper: (() => {
            const who = autos.get(rip.address)?.creator ?? rip.ripper;
            return { address: who, handle: shortAddr(who, 4), rips: ripsBy.get(who) ?? 0 };
          })(),
          auto: (() => {
            const a = autos.get(rip.address);
            return a ? { creator: a.creator, autoRipper: a.auto_ripper, step: a.step, error: a.error, lockSig: a.lock_sig, purchaseSig: a.purchase_sig } : undefined;
          })(),
          bettorCount: betsBy.get(rip.address)?.size ?? 0,
          feed,
          settled: settled.get(rip.address),
          lockTx: lockSigs.get(rip.address),
          me,
          revealUntil: revealUntil[rip.address],
          // The auto-market row also stores the duration, so a failed timer lookup never shrinks a long market to 3 minutes.
          durationSecs: timers.get(rip.address) ?? autos.get(rip.address)?.duration_secs,
          now,
        });
      });
  }, [snap, feedRows, settled, lockSigs, me, revealUntil, now, machines, timers, autos]);

  const bets = useMemo<Bet[]>(() => {
    if (!snap || !me) return [];
    const firstAt = new Map<string, number>();
    feedRows
      .filter((f) => f.wallet === me)
      .forEach((f) => {
        const key = `${f.rip}:${f.side}`;
        const t = Date.parse(f.placed_at);
        firstAt.set(key, Math.min(firstAt.get(key) ?? t, t));
      });
    return snap.bets
      .filter((b) => b.user === me)
      .flatMap((b) => {
        const m = snap.markets.get(b.market);
        if (!m) return [];
        const side = sideOf(m.kind, b.side);
        const rip = snap.rips.find((r) => r.address === m.rip);
        return [
          {
            id: b.address,
            sessionId: m.rip,
            side,
            amount: b.amount,
            placedAt: firstAt.get(`${m.rip}:${side}`) ?? rip?.createdAt ?? 0,
            claimed: b.claimed,
            wallet: b.user,
            market: b.market,
          },
        ];
      })
      .sort((a, b) => b.placedAt - a.placedAt);
  }, [snap, me, feedRows]);

  const stats = useMemo(() => statsFromConfig(snap?.config ?? null), [snap]);

  // ───────── Writes ─────────
  const signer = useCallback((): TxSigner | null => {
    if (!publicKey) return null;
    return {
      publicKey,
      signTransaction: signTransaction ? <T extends Transaction>(tx: T) => signTransaction(tx) : undefined,
      sendTransaction: (tx, conn) => sendTransaction(tx, conn),
    };
  }, [publicKey, signTransaction, sendTransaction]);

  const afterWrite = useCallback(() => {
    refresh();
    void syncIndexer(true);
  }, [refresh]);

  const faucet = useCallback<HitzStore['faucet']>(async () => {
    const s = signer();
    if (!s) return { ok: false, error: 'Connect Solflare first.' };
    try {
      const { signature } = await sendIxs(connection, s, [await faucetIx(connection, s.publicKey)]);
      afterWrite();
      return { ok: true, signature };
    } catch (e) {
      return { ok: false, error: txErrorMessage(e) };
    }
  }, [signer, connection, afterWrite]);

  const placeBet = useCallback<HitzStore['placeBet']>(
    async (sessionId, side, amt) => {
      const s = signer();
      if (!s) return { ok: false, error: 'Connect Solflare first.' };
      const session = sessions.find((x) => x.id === sessionId);
      if (!session || session.status !== 'OPEN') return { ok: false, error: 'Betting is closed for this rip.' };
      if (session.betBlocked || session.isMine) {
        return {
          ok: false,
          error: session.auto ? "You created this market (or it's the auto-ripper wallet), so you can't bet on it." : "You're the ripper on this one. Ripper wallets can't bet on their own market.",
        };
      }
      if (!(amt > 0)) return { ok: false, error: 'Enter an amount above zero.' };
      if (amt > balance) return { ok: false, error: 'Not enough test USDC. Use the faucet first.' };
      try {
        const market = side === 'HIT' || side === 'BRICK' ? session.hitMarket : session.chaseMarket;
        const ixs = await placeBetIxs(connection, s.publicKey, { rip: sessionId, market, side, amount: amt });
        const { signature } = await sendIxs(connection, s, ixs);
        afterWrite();
        return { ok: true, signature };
      } catch (e) {
        return { ok: false, error: txErrorMessage(e) };
      }
    },
    [signer, sessions, balance, connection, afterWrite],
  );

  const goLive = useCallback<HitzStore['goLive']>(
    async ({ pack, chaseMultiple, durationSecs, streamUrl }) => {
      const s = signer();
      if (!s) return { ok: false, error: 'Connect Solflare first.' };
      try {
        const { ix, rip } = await createRipIx(connection, s.publicKey, {
          packName: pack.id,
          packPrice: pack.price,
          chaseThreshold: Math.round(pack.price * chaseMultiple * 100) / 100,
        });
        // The stream link rides in this same transaction as a memo: one signature. hitz-indexer stores it for this wallet.
        const { signature } = await sendIxs(connection, s, streamUrl ? [ix, streamMemoIx(s.publicKey, streamUrl)] : [ix]);
        if (streamUrl) rememberStream(rip, streamUrl);
        // Store the chosen timer; if this fails the market falls back to the default timer.
        setTimers((prev) => new Map(prev).set(rip, durationSecs));
        await setMarketTimer(rip, durationSecs).catch(() => undefined);
        afterWrite();
        return { ok: true, sessionId: rip, signature };
      } catch (e) {
        return { ok: false, error: txErrorMessage(e) };
      }
    },
    [signer, connection, afterWrite],
  );

  const lockRip = useCallback<HitzStore['lockRip']>(
    async (sessionId) => {
      const s = signer();
      if (!s) return { ok: false, error: 'Connect Solflare first.' };
      try {
        const { signature } = await sendIxs(connection, s, [await lockRipIx(connection, s.publicKey, sessionId)]);
        setLockSigs((prev) => new Map(prev).set(sessionId, signature));
        afterWrite();
        void syncResolver(true);
        return { ok: true, signature };
      } catch (e) {
        return { ok: false, error: txErrorMessage(e) };
      }
    },
    [signer, connection, afterWrite],
  );

  const claimWhere = useCallback(
    async (filter: (b: Bet) => boolean): Promise<ClaimResult> => {
      const s = signer();
      if (!s) return { ok: false, error: 'Connect Solflare first.' };
      const claimable = buildPositions(bets.filter(filter), sessions).filter(isClaimable);
      if (!claimable.length) return { ok: false, error: 'Nothing to claim.' };
      const signatures: string[] = [];
      let amount = 0;
      try {
        for (let i = 0; i < claimable.length; i += CLAIMS_PER_TX) {
          const chunk = claimable.slice(i, i + CLAIMS_PER_TX);
          const ixs = await Promise.all(
            chunk.map((p) => claimIx(connection, s.publicKey, { rip: p.session.id, market: p.bet.market ?? '', bet: p.bet.id })),
          );
          const { signature } = await sendIxs(connection, s, ixs);
          signatures.push(signature);
          amount += chunk.reduce((sum, p) => sum + p.payout, 0);
        }
        afterWrite();
        return { ok: true, amount, signatures };
      } catch (e) {
        afterWrite();
        return { ok: false, error: txErrorMessage(e) };
      }
    },
    [signer, bets, sessions, connection, afterWrite],
  );

  const claimSession = useCallback<HitzStore['claimSession']>((id) => claimWhere((b) => b.sessionId === id), [claimWhere]);
  const claimAll = useCallback<HitzStore['claimAll']>(() => claimWhere(() => true), [claimWhere]);

  const value = useMemo<HitzStore>(
    () => ({
      sessions,
      bets,
      stats,
      balance,
      ready: !!snap,
      loadError,
      placeBet,
      claimSession,
      claimAll,
      faucet,
      goLive,
      lockRip,
      refresh,
    }),
    [sessions, bets, stats, balance, snap, loadError, placeBet, claimSession, claimAll, faucet, goLive, lockRip, refresh],
  );

  return <HitzStoreContext.Provider value={value}>{children}</HitzStoreContext.Provider>;
}

