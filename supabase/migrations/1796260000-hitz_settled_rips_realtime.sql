-- Let other devices see settled rips live.
do $$
begin
  begin alter publication supabase_realtime add table public.settled_rips; exception when others then null; end;
end $$;
