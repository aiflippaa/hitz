import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ResultTag from './ResultTag';
import WalletName from './WalletName';
import { supabase } from '@/lib/supabase';
import type { SettledRipRow } from '@/lib/social';

const money = (n: number) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Item({ r }: { r: SettledRipRow }) {
  const kind = r.hit ? 'hit' : 'brick';
  return (
    <Link to={`/market/${r.session_id}`} className="flex shrink-0 items-center gap-2 px-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
      <span className="max-w-[16rem] truncate text-foreground">{r.card_name}</span>
      {r.card_grade && <span>{r.card_grade}</span>}
      <span>·</span>
      <span className="tabular-nums text-foreground">{money(r.card_value)}</span>
      <span>·</span>
      <span>by</span>
      <WalletName address={r.ripper} streak={false} className="max-w-[9rem] text-foreground" />
      <span>·</span>
      <ResultTag kind={kind} size="sm" />
      {r.chase && <ResultTag kind="chase" size="sm">Chase</ResultTag>}
    </Link>
  );
}

/** Thin scrolling tape of the latest real settled rips, live via Supabase Realtime. */
export default function HitTicker() {
  const [rows, setRows] = useState<SettledRipRow[] | null>(null);

  useEffect(() => {
    let live = true;
    supabase
      .from('settled_rips')
      .select('*')
      .eq('source', 'onchain')
      .order('settled_at', { ascending: false })
      .limit(12)
      .then(({ data }) => live && setRows((data ?? []) as SettledRipRow[]));
    const ch = supabase
      .channel('settled-rips-tape')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'settled_rips' }, (p) => {
        const row = p.new as SettledRipRow & { source?: string };
        if (row.source === 'onchain') setRows((prev) => [row, ...(prev ?? [])].slice(0, 12));
      })
      .subscribe();
    return () => {
      live = false;
      void supabase.removeChannel(ch);
    };
  }, []);

  return (
    <div className="h-7 overflow-hidden border-t border-[hsl(var(--line))] bg-surface-sunken/60" aria-label="Latest settled rips">
      {rows === null ? null : rows.length === 0 ? (
        <p className="flex h-full items-center justify-center text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">No settled rips yet</p>
      ) : (
        <div className="ticker-track h-full items-center">
          {[0, 1].map((k) => (
            <div key={k} className="flex items-center" aria-hidden={k === 1}>
              {rows.map((r) => (
                <Item key={`${k}-${r.session_id}`} r={r} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
