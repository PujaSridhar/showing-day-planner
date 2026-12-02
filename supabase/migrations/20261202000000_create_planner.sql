-- Showing Day Planner schema. Run once in the Supabase SQL editor (or `npm run db:migrate`).

-- One cached Open-Meteo forecast per city. The app refreshes a row at most once an hour,
-- so page loads read from here instead of calling the weather API every time.
create table if not exists public.weather_cache (
  city        text        primary key,
  payload     jsonb       not null,
  fetched_at  timestamptz not null default now()
);

create table if not exists public.showings (
  id             bigint generated always as identity primary key,
  address        text        not null check (char_length(address) between 3 and 300),
  city           text        not null check (city in ('brampton', 'mississauga', 'toronto', 'vaughan', 'oakville',
                                                      'milton', 'markham', 'richmond-hill', 'burlington')),
  showing_date   date        not null,
  -- Start hour of the 2-hour slot, Toronto time: 10, 12, 14 or 16.
  slot_start     smallint    not null check (slot_start in (10, 12, 14, 16)),
  agent_name     text        not null check (char_length(agent_name) between 1 and 100),
  -- The forecast for this slot at the moment it was booked, so we can tell later if it turned bad.
  -- Null when the date was too far out to have a forecast yet.
  booked_score   smallint    check (booked_score between 0 and 100),
  booked_rating  text        check (booked_rating in ('great', 'good', 'fair', 'poor')),
  booked_reason  text,
  created_at     timestamptz not null default now()
);

-- The same property can't be double-booked for the same slot (address compared case-insensitively).
create unique index if not exists showings_unique_slot
  on public.showings (lower(address), showing_date, slot_start);

create index if not exists showings_date_slot_idx on public.showings (showing_date, slot_start);

-- The browser never talks to Supabase directly: only the app's server does, with credentials
-- kept in Vercel environment variables. RLS on with no policies means the public anon key
-- can't read or write these tables even if someone finds it.
alter table public.weather_cache enable row level security;
alter table public.showings enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.weather_cache, public.showings from anon, authenticated;
  end if;
end;
$$;
