-- Optional stream link per market (X, Twitch, YouTube, Kick, TikTok or any https URL).
-- Written only by the hitz-stream function after it verifies a wallet signature from the market's creator.
-- Read through the same function. RLS on with no client policies: the browser never touches this table directly.
create table if not exists public.market_streams (
  rip text primary key,
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  creator text not null,
  updated_at timestamptz not null default now()
);
alter table public.market_streams enable row level security;
