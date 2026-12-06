import { useEffect, useState } from 'react';
import { fetchRipPacks } from '@/lib/gacha';
import { watchLiveWins, type LiveWin } from '@/lib/liveWins';
import type { RipSession } from '@/lib/types';

const HITZ_POLL_MS = 3_000;

/**
 * The ripper's pull as soon as it is known, before the resolver settles the market. Two sources:
 *  - a pack bought and opened inside HITZ (openPack result, polled from hitz-gacha). Works for Test and Real mode.
 *  - Collector Crypt's mainnet Ably feed (fallback rips on collectorcrypt.com). Only the ripper's wins on this
 *    pack type, announced after the lock, count.
 * Unconfirmed preview either way.
 */
export function useLiveWin(session: RipSession): LiveWin | null {
  const [win, setWin] = useState<LiveWin | null>(null);
  const { id, status, lockedAt } = session;
  const packType = session.pack.id;
  const ripper = session.ripper.address;
  const active = (status === 'LOCKED' || status === 'RIPPING') && packType.includes('_');

  useEffect(() => {
    setWin(null);
    if (!active) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const packs = await fetchRipPacks(id);
        const p = packs.find((x) => x.opened_at && x.card_mint);
        if (p && live) {
          setWin({
            winner: ripper,
            memo: p.memo,
            packType: p.pack_type,
            at: Date.parse(p.opened_at!),
            insuredValue: p.insured_value ?? undefined,
            mode: p.mode,
            card: { mint: p.card_mint!, name: p.card_name ?? 'Card', image: p.card_image ?? undefined, grade: p.card_grade ?? undefined, cert: p.card_cert ?? undefined },
          });
          return;
        }
      } catch {
        /* keep polling */
      }
      if (live) timer = setTimeout(poll, HITZ_POLL_MS);
    };
    void poll();

    const stop = watchLiveWins(packType, (w) => {
      if (w.winner !== ripper) return;
      if (lockedAt && w.at < lockedAt - 5_000) return;
      setWin((prev) => prev ?? w);
    });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [id, active, packType, ripper, lockedAt]);

  return status === 'SETTLED' || status === 'VOID' ? null : win;
}
