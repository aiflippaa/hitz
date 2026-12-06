/**
 * Live reveals from Collector Crypt's Ably feed (channel `recent-winners-{packType}`, event `new-winner`).
 * The token endpoint issues a subscribe-only token; Ably re-calls it to renew. This is a speed-up only:
 * the card shown here is an unconfirmed preview, and settlement still comes from the chain and the resolver.
 */
import type { Realtime } from 'ably';
import { CC_API } from './ccApi';

export interface LiveWin {
  winner: string;
  memo?: string;
  packType?: string;
  /** ms epoch */
  at: number;
  /** USD */
  insuredValue?: number;
  /** Set when the pack was ripped inside HITZ: 'test' = dev-gacha devnet card, 'real' = mainnet. */
  mode?: 'test' | 'real';
  card: { mint?: string; name: string; image?: string; grade?: string; cert?: string };
}

interface RawWin {
  winner?: string;
  prizeWallet?: string;
  nft?: { address?: string; name?: string; image?: string; certid?: string; gradingCompany?: string; grade?: string };
  timestamp?: string;
  insuredValue?: number;
  gachaCode?: string;
  memo?: string;
}

let client: Promise<Realtime> | null = null;

function getClient(): Promise<Realtime> {
  client ??= import('ably').then(
    ({ Realtime: R }) =>
      new R({
        authCallback: (_params, cb) => {
          fetch(`${CC_API}/api/ably/token`)
            .then((r) => r.json())
            .then((body: unknown) => {
              // The TokenRequest may arrive as an object, a JSON string, or wrapped in an array.
              let t: unknown = Array.isArray(body) ? body[0] : body;
              if (typeof t === 'string') t = JSON.parse(t);
              cb(null, t as never);
            })
            .catch((e) => cb(e instanceof Error ? e.message : String(e), null));
        },
      }),
  );
  return client;
}

/** Subscribe to wins on one pack type. Returns an unsubscribe function. */
export function watchLiveWins(packType: string, onWin: (w: LiveWin) => void): () => void {
  let stopped = false;
  let cleanup: (() => void) | undefined;

  getClient()
    .then((ably) => {
      if (stopped) return;
      const ch = ably.channels.get(`recent-winners-${packType}`, { params: { rewind: '1' } });
      const handler = (msg: { data?: unknown }) => {
        const d = (typeof msg.data === 'string' ? JSON.parse(msg.data) : msg.data) as RawWin | undefined;
        if (!d?.winner || !d.nft?.name) return;
        const grade = d.nft.gradingCompany && d.nft.grade ? `${d.nft.gradingCompany} ${d.nft.grade}` : d.nft.grade;
        onWin({
          winner: d.prizeWallet ?? d.winner,
          memo: d.memo,
          packType: d.gachaCode,
          at: d.timestamp ? Date.parse(d.timestamp) : Date.now(),
          insuredValue: d.insuredValue,
          card: { mint: d.nft.address, name: d.nft.name, image: d.nft.image, grade, cert: d.nft.certid },
        });
      };
      void ch.subscribe('new-winner', handler);
      cleanup = () => {
        ch.unsubscribe('new-winner', handler);
        void ch.detach().catch(() => undefined);
      };
      if (stopped) cleanup();
    })
    .catch(() => undefined); // Feed unavailable: the resolver and 6s poll still reveal.

  return () => {
    stopped = true;
    cleanup?.();
  };
}
