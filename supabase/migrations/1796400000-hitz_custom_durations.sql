-- Custom market durations: any whole number of seconds from 1 minute to 24 hours.
-- The Solana program has no betting timer, so this is off-chain only.
-- The old check on duration_secs only allowed 60 / 180 / 300. Replace it on both tables that store a duration.
do $$
declare
  t text;
  c record;
begin
  foreach t in array array['market_timers', 'auto_markets'] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    for c in
      select conname
      from pg_constraint
      where conrelid = ('public.' || t)::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%duration_secs%'
    loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
    execute format(
      'alter table public.%I add constraint %I check (duration_secs between 60 and 86400)',
      t,
      t || '_duration_range'
    );
  end loop;
end $$;

-- The auto-ripper tick scans unfinished markets by last activity, so keep that cheap.
create index if not exists auto_markets_unfinished_updated_idx
  on public.auto_markets (updated_at)
  where step not in ('settled', 'failed');
