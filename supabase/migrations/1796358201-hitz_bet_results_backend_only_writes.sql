-- bet_results is written only by the backend (service role + SECURITY DEFINER settle triggers). Browsers read only.
drop policy if exists "Clients can record bet results" on public.bet_results;
drop policy if exists "wallet records its own bet result" on public.bet_results;
revoke insert, update, delete, truncate, references, trigger on public.bet_results from anon, authenticated;
grant select on public.bet_results to anon, authenticated;
alter table public.bet_results enable row level security;
notify pgrst, 'reload schema';