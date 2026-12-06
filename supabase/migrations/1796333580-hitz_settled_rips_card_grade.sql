-- The resolver writes card_grade for every settled rip; the column was missing, so every settled_rips write failed.
alter table public.settled_rips add column if not exists card_grade text;
alter table public.settled_rips add column if not exists card_cert text;
alter table public.settled_rips add column if not exists rip_mode text;
alter table public.settled_rips add column if not exists pack_type text;
alter table public.settled_rips add column if not exists value_source text;
alter table public.settled_rips add column if not exists flags text[];
alter table public.bet_results add column if not exists card_grade text;
notify pgrst, 'reload schema';