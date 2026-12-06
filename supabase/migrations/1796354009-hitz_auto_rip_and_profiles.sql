-- Auto-ripped markets: the HITZ auto-ripper wallet is the onchain ripper, the human creator is stored here.
-- RLS on, no policies: only edge functions (service role) read/write. The app reads through hitz-autorip / hitz-profile.
create table if not exists public.auto_markets (
  rip text primary key,
  creator text not null,
  auto_ripper text not null,
  pack_type text not null,
  price numeric not null,
  duration_secs int not null,
  mode text not null default 'test',
  step text not null default 'open',
  error text,
  attempts int not null default 0,
  busy_until timestamptz,
  lock_sig text,
  purchase_sig text,
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.auto_markets enable row level security;
create index if not exists auto_markets_creator_idx on public.auto_markets (creator);
create index if not exists auto_markets_step_idx on public.auto_markets (step);

-- Usernames live in public.hitz_profiles (see the next migration). The unrelated, pre-existing public.profiles
-- table belongs to another app and is never touched by HITZ.

-- Creator bets are flagged and excluded from leaders/stats (the program can only block the onchain ripper wallet).
alter table public.bet_results add column if not exists excluded boolean not null default false;
alter table public.bets add column if not exists creator_bet boolean not null default false;

-- The creator shows as the ripper everywhere: rewrite ripper on settled rows and flag creator bets.
create or replace function public.hitz_creator_bet_results() returns trigger language plpgsql as $$
declare c text;
begin
  select creator into c from public.auto_markets where rip = new.session_id;
  if c is not null then
    new.ripper := c;
    if new.wallet = c then new.excluded := true; end if;
  end if;
  return new;
end $$;
drop trigger if exists hitz_creator_bet_results on public.bet_results;
create trigger hitz_creator_bet_results before insert or update on public.bet_results for each row execute function public.hitz_creator_bet_results();

create or replace function public.hitz_creator_bets() returns trigger language plpgsql as $$
declare c text;
begin
  select creator into c from public.auto_markets where rip = new.rip;
  if c is not null and new.wallet = c then new.creator_bet := true; end if;
  return new;
end $$;
drop trigger if exists hitz_creator_bets on public.bets;
create trigger hitz_creator_bets before insert or update on public.bets for each row execute function public.hitz_creator_bets();

create or replace function public.hitz_creator_settled() returns trigger language plpgsql as $$
declare c text;
begin
  select creator into c from public.auto_markets where rip = new.session_id;
  if c is not null then
    new.ripper := c;
    if new.flags is not null then
      new.flags := array(select f from unnest(new.flags) f where f not like '%does not show the ripper wallet%');
      if coalesce(cardinality(new.flags), 0) = 0 then new.flags := null; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hitz_creator_settled on public.settled_rips;
create trigger hitz_creator_settled before insert or update on public.settled_rips for each row execute function public.hitz_creator_settled();

-- Auto-rip scheduler: every 15 seconds (falls back to every minute if sub-minute cron is unavailable).
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
declare
  hdr jsonb := jsonb_build_object('Content-Type', 'application/json',
    'Authorization', 'Bearer <SUPABASE_ANON_KEY>');
  cmd text := format($c$select net.http_post(url := 'https://tjegtfszilpdmyyvcmgz.supabase.co/functions/v1/hitz-autorip', headers := %L::jsonb, body := '{"action":"tick"}'::jsonb)$c$, hdr);
begin
  begin
    perform cron.schedule('hitz-autorip-tick', '15 seconds', cmd);
  exception when others then
    perform cron.schedule('hitz-autorip-tick', '* * * * *', cmd);
  end;
end $$;
notify pgrst, 'reload schema';