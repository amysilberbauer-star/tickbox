-- Run stats on photos and Strava linking.
--
-- * Stats are offered on running, walking, swimming, cycling and reading series.
-- * Typed-in stats (distance and time) live on the post, so friends can see them.
-- * Strava stats live in post_runs, which only the owner can read. Strava's
--   API rules don't allow showing one person's Strava data to anyone else.
-- * Strava sign-in tokens live in strava_tokens, which the app can never read.
--   Only the server (with the secret key) uses them.

-- ---------------------------------------------------------------------------
-- Series settings
-- ---------------------------------------------------------------------------
-- activity: run, walk, swim, ride or read. Only these series offer stats,
-- and stats are always optional.
alter table public.series
  add column if not exists activity text,
  add column if not exists use_strava boolean not null default false;

alter table public.series drop constraint if exists series_activity_check;
alter table public.series add constraint series_activity_check
  check (activity is null or activity in ('run', 'walk', 'swim', 'ride', 'read'));
alter table public.series drop constraint if exists series_use_strava_check;
alter table public.series add constraint series_use_strava_check
  check (not use_strava or coalesce(activity in ('run', 'walk', 'swim', 'ride'), false));

-- ---------------------------------------------------------------------------
-- Typed-in stats on a post (friends can see these)
-- stat_value is in the series' own unit: km for running, walking and
-- cycling, metres for swimming, pages for reading.
-- ---------------------------------------------------------------------------
alter table public.posts
  add column if not exists stat_value numeric(9, 2),
  add column if not exists stat_seconds int;

alter table public.posts drop constraint if exists posts_stat_value_check;
alter table public.posts add constraint posts_stat_value_check check (stat_value is null or (stat_value > 0 and stat_value <= 100000));
alter table public.posts drop constraint if exists posts_stat_seconds_check;
alter table public.posts add constraint posts_stat_seconds_check check (stat_seconds is null or (stat_seconds > 0 and stat_seconds < 172800));

-- ---------------------------------------------------------------------------
-- Strava connection
-- ---------------------------------------------------------------------------
create table if not exists public.strava_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  athlete_id bigint not null unique,
  athlete_name text not null default '',
  connected_at timestamptz not null default now()
);

create table if not exists public.strava_tokens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null
);

-- A Strava activity attached to a post. Only its owner can see it.
create table if not exists public.post_runs (
  post_id uuid primary key references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_id bigint not null,
  name text not null default '',
  sport_type text not null default '',
  distance_m real not null default 0,
  moving_s int not null default 0,
  elevation_m real not null default 0,
  polyline text not null default '',
  started_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists post_runs_user_idx on public.post_runs (user_id);

-- Strava can send the same "new activity" event more than once.
create table if not exists public.strava_events_seen (
  activity_id bigint primary key,
  created_at timestamptz not null default now()
);

alter table public.strava_accounts enable row level security;
alter table public.strava_tokens enable row level security;
alter table public.post_runs enable row level security;
alter table public.strava_events_seen enable row level security;

drop policy if exists "see own strava account" on public.strava_accounts;
create policy "see own strava account" on public.strava_accounts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "see own runs" on public.post_runs;
create policy "see own runs" on public.post_runs
  for select to authenticated using (user_id = auth.uid());

-- Everything else (connecting, tokens, attaching runs) goes through the server.
revoke all on public.strava_accounts, public.strava_tokens, public.post_runs, public.strava_events_seen from anon;
revoke all on public.strava_tokens, public.strava_events_seen from authenticated;
revoke insert, update, delete on public.strava_accounts, public.post_runs from authenticated;
grant select on public.strava_accounts, public.post_runs to authenticated;

-- Series that already exist: work out the kind from the name, the same way
-- the app does for new series.
update public.series set activity = case
    when name ~* '\m(run|runs|running|runner|jog|jogs|jogging|5k|10k|parkrun|marathon)\M' then 'run'
    when name ~* '\m(walk|walks|walking|hike|hikes|hiking|steps|stroll)\M' then 'walk'
    when name ~* '\m(swim|swims|swimming|laps|pool)\M' then 'swim'
    when name ~* '\m(cycle|cycles|cycling|bike|bikes|biking|ride|rides|riding)\M' then 'ride'
    when name ~* '\m(read|reads|reading|book|books|pages|novel)\M' then 'read'
  end
 where activity is null;
