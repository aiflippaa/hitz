-- Every pack HITZ generates through the Collector Crypt Gacha API for a locked rip.
-- The row is written by the hitz-gacha function BEFORE the ripper signs, so the market is bound to these memos.
-- The resolver settles on the earliest paid memo. Service role only: no client policies.
create table if not exists public.rip_packs (
  memo text primary key,
  rip text not null,
  mode text not null check (mode in ('test', 'real')),
  player text not null,
  pack_type text not null,
  price numeric not null,
  purchase_sig text,
  submitted_at timestamptz,
  card_mint text,
  card_name text,
  card_image text,
  card_grade text,
  card_cert text,
  rarity text,
  insured_value numeric,
  transfer_sig text,
  vrf_proof text,
  roll bigint,
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists rip_packs_rip_idx on public.rip_packs (rip, created_at);
alter table public.rip_packs enable row level security;

-- Which Collector Crypt environment settled the rip: 'test' (devnet) or 'real' (mainnet).
alter table public.settled_rips add column if not exists rip_mode text;
