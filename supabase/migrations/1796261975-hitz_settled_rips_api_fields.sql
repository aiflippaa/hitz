alter table public.settled_rips add column if not exists pack_type text;
alter table public.settled_rips add column if not exists value_source text;
alter table public.settled_rips add column if not exists flags text[];