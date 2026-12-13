-- Tickbox core schema: profiles, series, posts, follows, congratulations.
-- Privacy is enforced here with row-level security, not only in the app.
--
-- Rules:
--   * You can always see and change your own things.
--   * Other people can see your series and its photos only while it is
--     "current": active, or finished within the last 7 days (so friends can
--     congratulate you). After that it is a past series and only you see it.
--   * Series that ended early are never shown to anyone else.
--   * A private account's current series are visible only to approved followers.
--     A public account's current series are visible to any signed-in user.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique
    check (username ~ '^[a-zA-Z0-9_.]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  is_private boolean not null default true,
  notify_congrats boolean not null default true,
  created_at timestamptz not null default now()
);

-- Create a profile automatically when someone signs up. The app passes
-- username, display_name and is_private as sign-up metadata.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name, is_private)
  values (
    new.id,
    new.raw_user_meta_data ->> 'username',
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), new.raw_user_meta_data ->> 'username'),
    coalesce((new.raw_user_meta_data ->> 'is_private')::boolean, true)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets the sign-up form check a username before creating the account.
create function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (select 1 from public.profiles where username = name::citext);
$$;

grant execute on function public.username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Follows (used by the social stage, created now so privacy rules are complete)
-- ---------------------------------------------------------------------------
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee_idx on public.follows (followee_id, status);

-- Following a public account is accepted straight away; a private one waits
-- for approval. The follower can never approve their own request.
create function public.follows_set_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.status := case
      when (select is_private from public.profiles where id = new.followee_id) then 'pending'
      else 'accepted'
    end;
    new.created_at := now();
  elsif tg_op = 'UPDATE' then
    if new.follower_id <> old.follower_id or new.followee_id <> old.followee_id then
      raise exception 'Cannot change who a follow is between';
    end if;
  end if;
  return new;
end;
$$;

create trigger follows_set_status
  before insert or update on public.follows
  for each row execute function public.follows_set_status();

-- ---------------------------------------------------------------------------
-- Series
-- ---------------------------------------------------------------------------
create table public.series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  total_days int not null check (total_days between 1 and 365),
  reminder_time time not null default '07:00',
  evening_nudge boolean not null default true,
  reason text not null default '' check (char_length(reason) <= 200),
  timezone text not null default 'UTC',
  start_date date not null,
  grace_days int not null default 1,
  status text not null default 'active' check (status in ('active', 'completed', 'ended_early')),
  completed_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create index series_user_idx on public.series (user_id, status);

-- Today's date in the series owner's time zone.
create function public.series_today(tz text)
returns date
language sql
stable
as $$
  select (now() at time zone coalesce(nullif(tz, ''), 'UTC'))::date;
$$;

-- New series: start today, in the owner's time zone, always active.
create function public.series_before_insert()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.timezone) then
    new.timezone := 'UTC';
  end if;
  new.user_id := auth.uid();
  new.start_date := public.series_today(new.timezone);
  new.status := 'active';
  new.grace_days := 1;
  new.completed_at := null;
  new.ended_at := null;
  new.created_at := now();
  return new;
end;
$$;

create trigger series_before_insert
  before insert on public.series
  for each row execute function public.series_before_insert();

-- Owners may edit the name, reason and reminders, or end a series early.
-- Everything else (dates, progress, completion) is controlled by the database.
create function public.series_before_update()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id <> old.user_id or new.total_days <> old.total_days
       or new.start_date <> old.start_date or new.timezone <> old.timezone
       or new.grace_days <> old.grace_days or new.created_at <> old.created_at
       or new.completed_at is distinct from old.completed_at then
      raise exception 'These series details cannot be changed';
    end if;
    if new.status <> old.status then
      if not (old.status = 'active' and new.status = 'ended_early') then
        raise exception 'A series can only be ended early while it is active';
      end if;
      new.ended_at := now();
    elsif new.ended_at is distinct from old.ended_at then
      raise exception 'These series details cannot be changed';
    end if;
  end if;
  return new;
end;
$$;

create trigger series_before_update
  before update on public.series
  for each row execute function public.series_before_update();

-- ---------------------------------------------------------------------------
-- Posts: one date-stamped photo per day
-- ---------------------------------------------------------------------------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day_number int not null,
  local_date date not null,
  taken_at timestamptz not null default now(),
  photo_path text not null,
  caption text not null default '' check (char_length(caption) <= 150),
  created_at timestamptz not null default now(),
  unique (series_id, day_number),
  unique (series_id, local_date)
);

create index posts_series_idx on public.posts (series_id, day_number);
create index posts_user_created_idx on public.posts (user_id, created_at desc);

-- How many days the owner has missed in a series, not counting today.
create function public.series_missed_days(s public.series)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    0,
    (public.series_today(s.timezone) - s.start_date)
      - (select count(*)::int from public.posts p
          where p.series_id = s.id and p.local_date < public.series_today(s.timezone))
  );
$$;

-- Mark any of the signed-in user's active series as ended early when they have
-- missed more days than their grace allows. The app calls this on load.
create function public.sync_my_series()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.series s
     set status = 'ended_early', ended_at = now()
   where s.user_id = auth.uid()
     and s.status = 'active'
     and public.series_missed_days(s) > s.grace_days;
end;
$$;

grant execute on function public.sync_my_series() to authenticated;

-- The database decides the date, the day number and whether posting is allowed.
create function public.posts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.series;
  today date;
  done int;
begin
  select * into s from public.series where id = new.series_id for update;
  if not found or s.user_id <> auth.uid() then
    raise exception 'Series not found';
  end if;
  if s.status <> 'active' then
    raise exception 'This series is no longer active';
  end if;
  if public.series_missed_days(s) > s.grace_days then
    update public.series set status = 'ended_early', ended_at = now() where id = s.id;
    raise exception 'This series ended because more than % day was missed', s.grace_days;
  end if;

  today := public.series_today(s.timezone);
  if exists (select 1 from public.posts where series_id = s.id and local_date = today) then
    raise exception 'You have already posted today';
  end if;

  select count(*) into done from public.posts where series_id = s.id;

  new.user_id := auth.uid();
  new.local_date := today;
  new.taken_at := now();
  new.created_at := now();
  new.day_number := done + 1;

  if new.photo_path not like (auth.uid()::text || '/' || s.id::text || '/%') then
    raise exception 'Photo must be uploaded to your own folder';
  end if;
  return new;
end;
$$;

create trigger posts_before_insert
  before insert on public.posts
  for each row execute function public.posts_before_insert();

create function public.posts_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.series
     set status = 'completed', completed_at = now()
   where id = new.series_id
     and status = 'active'
     and (select count(*) from public.posts where series_id = new.series_id) >= total_days;
  return new;
end;
$$;

create trigger posts_after_insert
  after insert on public.posts
  for each row execute function public.posts_after_insert();

-- Only the caption can be edited after posting.
create function public.posts_before_update()
returns trigger
language plpgsql
as $$
begin
  if new.series_id <> old.series_id or new.user_id <> old.user_id
     or new.day_number <> old.day_number or new.local_date <> old.local_date
     or new.taken_at <> old.taken_at or new.photo_path <> old.photo_path
     or new.created_at <> old.created_at then
    raise exception 'Only the caption can be changed';
  end if;
  return new;
end;
$$;

create trigger posts_before_update
  before update on public.posts
  for each row execute function public.posts_before_update();

-- ---------------------------------------------------------------------------
-- Congratulations on finished series
-- ---------------------------------------------------------------------------
create table public.congrats (
  series_id uuid not null references public.series (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (series_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Visibility helpers (security definer so they can read follows/series
-- without recursing through RLS)
-- ---------------------------------------------------------------------------

-- Can the signed-in user see this person's current activity?
create function public.can_view_user(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    target = auth.uid()
    or exists (select 1 from public.profiles p where p.id = target and not p.is_private)
    or exists (
      select 1 from public.follows f
       where f.follower_id = auth.uid() and f.followee_id = target and f.status = 'accepted'
    )
  );
$$;

-- Is this series "current" (not a past series)?
create function public.series_is_current(status text, completed_at timestamptz)
returns boolean
language sql
stable
as $$
  select status = 'active'
      or (status = 'completed' and completed_at > now() - interval '7 days');
$$;

-- Can the signed-in user see this series and its photos?
create function public.can_view_series(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.series s
     where s.id = sid
       and (
         s.user_id = auth.uid()
         or (public.series_is_current(s.status, s.completed_at) and public.can_view_user(s.user_id))
       )
  );
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.series enable row level security;
alter table public.posts enable row level security;
alter table public.congrats enable row level security;

-- Profiles: name, username and the private flag are visible to signed-in
-- users so people can find each other. Email stays in auth and is never exposed.
create policy "profiles readable by signed-in users" on public.profiles
  for select to authenticated using (true);
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Follows: visible to the two people involved.
create policy "see own follows" on public.follows
  for select to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid());
create policy "follow someone" on public.follows
  for insert to authenticated with check (follower_id = auth.uid());
create policy "approve a follow request" on public.follows
  for update to authenticated
  using (followee_id = auth.uid()) with check (followee_id = auth.uid() and status = 'accepted');
create policy "unfollow or remove a follower" on public.follows
  for delete to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid());

-- Series
create policy "see own or visible current series" on public.series
  for select to authenticated using (
    user_id = auth.uid()
    or (public.series_is_current(status, completed_at) and public.can_view_user(user_id))
  );
create policy "start own series" on public.series
  for insert to authenticated with check (user_id = auth.uid());
create policy "edit own series" on public.series
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own series" on public.series
  for delete to authenticated using (user_id = auth.uid());

-- Posts
create policy "see posts of visible series" on public.posts
  for select to authenticated using (user_id = auth.uid() or public.can_view_series(series_id));
create policy "post to own series" on public.posts
  for insert to authenticated with check (user_id = auth.uid());
create policy "edit own caption" on public.posts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own post" on public.posts
  for delete to authenticated using (user_id = auth.uid());

-- Congratulations: you can cheer a finished series you can see (not your own),
-- and see the cheers on series you can see.
create policy "see congrats on visible series" on public.congrats
  for select to authenticated using (public.can_view_series(series_id));
create policy "congratulate a finished series" on public.congrats
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.can_view_series(series_id)
    and exists (
      select 1 from public.series s
       where s.id = series_id and s.status = 'completed' and s.user_id <> auth.uid()
    )
  );
create policy "take back congrats" on public.congrats
  for delete to authenticated using (user_id = auth.uid());

-- Keep anonymous visitors out of everything except the username check.
revoke all on public.profiles, public.follows, public.series, public.posts, public.congrats from anon;

-- ---------------------------------------------------------------------------
-- Photo storage: private bucket, files under <user id>/<series id>/...
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "upload own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "delete own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- A photo can be viewed by its owner, or by anyone who can see the post it
-- belongs to.
create function public.can_view_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.posts p
     where p.photo_path = object_name and public.can_view_series(p.series_id)
  );
$$;

create policy "view own photos and photos of visible posts" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.can_view_photo(name)
    )
  );
