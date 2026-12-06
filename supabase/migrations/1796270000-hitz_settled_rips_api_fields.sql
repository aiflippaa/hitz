-- Collector Crypt API fields: the API packType, where the card value came from, and any API-vs-chain disagreements.
alter table public.settled_rips add column if not exists pack_type text;
alter table public.settled_rips add column if not exists value_source text;
alter table public.settled_rips add column if not exists flags text[];
