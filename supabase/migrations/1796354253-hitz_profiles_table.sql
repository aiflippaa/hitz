-- "profiles" already belongs to another app in this project; HITZ usernames live in hitz_profiles.
create table if not exists public.hitz_profiles (
  wallet text primary key,
  username text not null,
  username_lower text not null unique,
  created_at timestamptz not null default now()
);
alter table public.hitz_profiles enable row level security;
-- No policies: only the hitz-profile edge function (service role) reads and writes.
