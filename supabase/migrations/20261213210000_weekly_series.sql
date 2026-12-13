-- Weekly series: "X times a week for N weeks" (for example gym 3 times a week).
--
-- * frequency is 'daily' (one photo every day) or 'weekly'.
-- * per_week is how many photos a week (1 to 6) for weekly series; 7 for daily.
-- * total_days stays the total number of photos needed (per_week x weeks).
-- * Weeks run in 7-day blocks from the start date. At most one photo a day,
--   and at most per_week photos in any one week.
-- * Grace: one short week is allowed (the series runs on an extra week to make
--   up the photos); a second short week ends the series early.
--
-- This file also includes the start-date rules, so it is safe to run even if
-- the start-date update was skipped.

alter table public.series
  add column if not exists frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  add column if not exists per_week int not null default 7 check (per_week between 1 and 7);

create or replace function public.series_before_insert()
returns trigger
language plpgsql
as $$
declare
  today date;
begin
  if not exists (select 1 from pg_timezone_names where name = new.timezone) then
    new.timezone := 'UTC';
  end if;
  today := public.series_today(new.timezone);
  if new.start_date is null or new.start_date < today or new.start_date > today + 30 then
    new.start_date := today;
  end if;
  if new.frequency = 'weekly' then
    if new.per_week is null or new.per_week not between 1 and 6 then
      raise exception 'Weekly series are 1 to 6 times a week';
    end if;
  else
    new.frequency := 'daily';
    new.per_week := 7;
  end if;
  new.user_id := auth.uid();
  new.status := 'active';
  new.grace_days := 1;
  new.completed_at := null;
  new.ended_at := null;
  new.created_at := now();
  return new;
end;
$$;

create or replace function public.series_before_update()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id <> old.user_id or new.total_days <> old.total_days
       or new.start_date <> old.start_date or new.timezone <> old.timezone
       or new.grace_days <> old.grace_days or new.created_at <> old.created_at
       or new.frequency <> old.frequency or new.per_week <> old.per_week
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

-- Misses so far, not counting the current day (daily) or week (weekly).
-- Daily: days with no photo. Weekly: finished weeks with too few photos.
create or replace function public.series_missed_days(s public.series)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today date := public.series_today(s.timezone);
  full_weeks int;
  short_weeks int := 0;
  i int;
begin
  if today <= s.start_date then
    return 0;
  end if;
  if s.frequency = 'weekly' then
    full_weeks := (today - s.start_date) / 7;
    for i in 0 .. full_weeks - 1 loop
      if (select count(*) from public.posts p
           where p.series_id = s.id
             and p.local_date >= s.start_date + i * 7
             and p.local_date < s.start_date + (i + 1) * 7) < s.per_week then
        short_weeks := short_weeks + 1;
      end if;
    end loop;
    return short_weeks;
  end if;
  return greatest(
    0,
    (today - s.start_date)
      - (select count(*)::int from public.posts p where p.series_id = s.id and p.local_date < today)
  );
end;
$$;

create or replace function public.posts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.series;
  today date;
  done int;
  week_start date;
begin
  select * into s from public.series where id = new.series_id for update;
  if not found or s.user_id <> auth.uid() then
    raise exception 'Series not found';
  end if;
  if s.status <> 'active' then
    raise exception 'This series is no longer active';
  end if;

  today := public.series_today(s.timezone);
  if today < s.start_date then
    raise exception 'This series starts on %', to_char(s.start_date, 'Dy DD Mon');
  end if;

  if public.series_missed_days(s) > s.grace_days then
    raise exception 'This series ended because too many % were missed',
      case when s.frequency = 'weekly' then 'weeks' else 'days' end;
  end if;

  if exists (select 1 from public.posts where series_id = s.id and local_date = today) then
    raise exception 'You have already posted today';
  end if;

  if s.frequency = 'weekly' then
    week_start := s.start_date + ((today - s.start_date) / 7) * 7;
    if (select count(*) from public.posts
         where series_id = s.id and local_date >= week_start and local_date < week_start + 7) >= s.per_week then
      raise exception 'You have already done % this week', s.per_week;
    end if;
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
