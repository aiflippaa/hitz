create table if not exists public.market_streams (
  rip text primary key,
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  creator text not null,
  updated_at timestamptz not null default now()
);
alter table public.market_streams enable row level security;