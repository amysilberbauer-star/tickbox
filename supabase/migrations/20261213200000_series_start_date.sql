-- Let people schedule a series to start on a later day (up to 30 days ahead).
-- Posting is blocked until the start date, and missed days only count from it.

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
  -- Today by default; a later day only if it is within the next 30 days.
  if new.start_date is null or new.start_date < today or new.start_date > today + 30 then
    new.start_date := today;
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
    raise exception 'This series ended because more than % day was missed', s.grace_days;
  end if;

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
