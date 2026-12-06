-- Betting timer chosen by the ripper at GO LIVE. The onchain program has no timer, so this only drives the countdown.
-- Written and read through the hitz-timer function (service role). No client policies.
create table if not exists public.market_timers (
  rip text primary key,
  duration_secs integer not null check (duration_secs in (60, 180, 300)),
  created_at timestamptz not null default now()
);
alter table public.market_timers enable row level security;
