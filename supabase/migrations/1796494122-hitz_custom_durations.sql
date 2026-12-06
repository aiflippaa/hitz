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

create index if not exists auto_markets_unfinished_updated_idx
  on public.auto_markets (updated_at)
  where step not in ('settled', 'failed');