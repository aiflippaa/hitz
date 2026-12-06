-- Indexed onchain data. Browsers read only; the indexer and resolver write with the service role.

create table if not exists public.onchain_events (
  signature text not null,
  idx int not null,
  name text not null,
  data jsonb not null,
  slot bigint not null,
  block_time timestamptz,
  primary key (signature, idx)
);
create index if not exists onchain_events_slot_idx on public.onchain_events (slot desc);

create table if not exists public.indexer_state (
  id text primary key,
  last_signature text,
  last_slot bigint,
  last_run_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.rips (
  rip text primary key,
  rip_id bigint not null,
  ripper text not null,
  pack_name text not null,
  pack_price numeric not null,
  chase_threshold numeric not null,
  hit_market text not null,
  chase_market text not null,
  status text not null default 'OPEN' check (status in ('OPEN','LOCKED','SETTLED','VOID')),
  created_at timestamptz not null,
  create_sig text not null,
  lock_slot bigint,
  lock_sig text,
  locked_at timestamptz,
  pulled_value numeric,
  rip_signature text,
  hit boolean,
  chase boolean,
  resolve_sig text,
  resolved_at timestamptz,
  refund_sig text
);
create index if not exists rips_ripper_idx on public.rips (ripper);
create index if not exists rips_status_idx on public.rips (status);

create table if not exists public.bets (
  signature text not null,
  idx int not null,
  rip text not null,
  market text not null,
  kind text not null check (kind in ('HIT_BRICK','CHASE')),
  wallet text not null,
  side text not null check (side in ('HIT','BRICK','YES','NO')),
  amount numeric not null check (amount > 0),
  slot bigint not null,
  placed_at timestamptz not null,
  primary key (signature, idx)
);
create index if not exists bets_rip_idx on public.bets (rip, placed_at desc);
create index if not exists bets_wallet_idx on public.bets (wallet);

create table if not exists public.resolver_log (
  id bigint generated always as identity primary key,
  rip text not null,
  status text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists resolver_log_rip_idx on public.resolver_log (rip, created_at desc);

-- One settled_rips record per rip feeds every screen.
alter table public.settled_rips add column if not exists source text not null default 'legacy';
alter table public.settled_rips add column if not exists rip_id bigint;
alter table public.settled_rips add column if not exists pack_id text;
alter table public.settled_rips add column if not exists pack_name text;
alter table public.settled_rips add column if not exists card_mint text;
alter table public.settled_rips add column if not exists card_cert text;
alter table public.settled_rips add column if not exists memo text;
alter table public.settled_rips add column if not exists purchase_sig text;
alter table public.settled_rips add column if not exists purchase_slot bigint;
alter table public.settled_rips add column if not exists purchased_at timestamptz;
alter table public.settled_rips add column if not exists rip_slot bigint;
alter table public.settled_rips add column if not exists ripped_at timestamptz;
alter table public.settled_rips add column if not exists lock_sig text;
alter table public.settled_rips add column if not exists lock_slot bigint;
alter table public.settled_rips add column if not exists locked_at timestamptz;
alter table public.settled_rips add column if not exists resolve_sig text;
alter table public.settled_rips add column if not exists multiplier numeric;
alter table public.settled_rips add column if not exists buyback_sig text;
create index if not exists settled_rips_source_idx on public.settled_rips (source, settled_at desc);

alter table public.bet_results add column if not exists source text not null default 'legacy';
alter table public.bet_results add column if not exists rip_id bigint;
alter table public.bet_results add column if not exists market text;
alter table public.bet_results add column if not exists claimed boolean not null default false;
create index if not exists bet_results_source_idx on public.bet_results (source, settled_at desc);

-- RLS: public read only.
alter table public.onchain_events enable row level security;
alter table public.indexer_state enable row level security;
alter table public.rips enable row level security;
alter table public.bets enable row level security;
alter table public.resolver_log enable row level security;

create policy "rips are public" on public.rips for select to anon, authenticated using (char_length(rip) >= 32);
create policy "bets are public" on public.bets for select to anon, authenticated using (amount > 0);
create policy "onchain events are public" on public.onchain_events for select to anon, authenticated using (char_length(signature) >= 64);

-- Revoke every browser write on stats tables. Only the service role writes.
revoke insert, update, delete on public.settled_rips from anon, authenticated;
revoke insert, update, delete on public.bet_results from anon, authenticated;
revoke insert, update, delete on public.rips from anon, authenticated;
revoke insert, update, delete on public.bets from anon, authenticated;
revoke insert, update, delete on public.onchain_events from anon, authenticated;
revoke all on public.indexer_state from anon, authenticated;
revoke all on public.resolver_log from anon, authenticated;

do $$
begin
  begin alter publication supabase_realtime add table public.rips; exception when others then null; end;
  begin alter publication supabase_realtime add table public.bets; exception when others then null; end;
  begin alter publication supabase_realtime add table public.bet_results; exception when others then null; end;
end $$;
