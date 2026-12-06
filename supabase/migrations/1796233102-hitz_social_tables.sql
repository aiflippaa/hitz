create table if not exists public.settled_rips (
  session_id text primary key,
  ripper text not null check (char_length(ripper) between 32 and 44),
  pack_label text not null,
  pack_price numeric not null check (pack_price > 0),
  card_name text not null,
  card_grade text,
  card_image text,
  card_value numeric not null check (card_value >= 0),
  hit boolean not null,
  chase boolean not null,
  rip_sig text not null,
  cert_id text,
  settled_at timestamptz not null default now()
);
alter table public.settled_rips enable row level security;
create policy "settled rips are public" on public.settled_rips for select to anon, authenticated using (card_value >= 0);
create policy "ripper records a settled rip" on public.settled_rips for insert to anon, authenticated with check (char_length(ripper) between 32 and 44 and pack_price > 0 and card_value >= 0);
create index if not exists settled_rips_settled_at_idx on public.settled_rips (settled_at desc);
create index if not exists settled_rips_ripper_idx on public.settled_rips (ripper);

create table if not exists public.bet_results (
  id uuid primary key default gen_random_uuid(),
  bet_id text not null unique,
  wallet text not null check (char_length(wallet) between 32 and 44),
  session_id text not null,
  side text not null check (side in ('HIT','BRICK','YES','NO')),
  amount numeric not null check (amount > 0),
  outcome text not null check (outcome in ('WON','LOST','REFUND')),
  payout numeric not null default 0 check (payout >= 0),
  profit numeric not null default 0,
  ripper text,
  pack_label text,
  card_name text,
  card_image text,
  card_value numeric,
  settled_at timestamptz not null default now()
);
alter table public.bet_results enable row level security;
create policy "bet results are public" on public.bet_results for select to anon, authenticated using (amount > 0);
create policy "wallet records its own bet result" on public.bet_results for insert to anon, authenticated with check (char_length(wallet) between 32 and 44 and amount > 0 and payout >= 0);
create index if not exists bet_results_wallet_idx on public.bet_results (wallet, settled_at desc);
create index if not exists bet_results_settled_idx on public.bet_results (settled_at desc);

create table if not exists public.follows (
  follower text not null check (char_length(follower) between 32 and 44),
  ripper text not null check (char_length(ripper) between 32 and 44),
  created_at timestamptz not null default now(),
  primary key (follower, ripper),
  check (follower <> ripper)
);
alter table public.follows enable row level security;
create policy "follows are public" on public.follows for select to anon, authenticated using (char_length(follower) >= 32);
create policy "wallet follows a ripper" on public.follows for insert to anon, authenticated with check (char_length(follower) between 32 and 44 and char_length(ripper) between 32 and 44);
create policy "wallet unfollows a ripper" on public.follows for delete to anon, authenticated using (char_length(follower) >= 32);

alter publication supabase_realtime add table public.settled_rips;