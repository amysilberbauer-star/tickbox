-- Phone notifications: daily reminders, the 8 pm nudge, and push alerts for
-- high fives, congratulations and follows.
--
-- The app's server (on Vercel) is called every 5 minutes by a scheduled job
-- (set up separately, see the README) and asks the two functions below what to
-- send. Only the server's secret key can call them.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "see own devices" on public.push_subscriptions;
create policy "see own devices" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "add own device" on public.push_subscriptions;
create policy "add own device" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "remove own device" on public.push_subscriptions;
create policy "remove own device" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;

-- One reminder of each kind per series per day.
create table if not exists public.reminder_log (
  series_id uuid not null references public.series (id) on delete cascade,
  local_date date not null,
  kind text not null check (kind in ('reminder', 'nudge')),
  sent_at timestamptz not null default now(),
  primary key (series_id, local_date, kind)
);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;

alter table public.notifications add column if not exists pushed_at timestamptz;

-- Reminders that are due now. Each is returned once (it is logged as sent).
create or replace function public.reminders_due()
returns table (user_id uuid, series_id uuid, kind text, title text, body text)
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.series;
  local_now timestamp;
  today date;
  t time;
  done int;
  week_done int;
  week_no int;
  days_left_in_week int;
  k text;
begin
  for s in
    select se.* from public.series se
     where se.status = 'active'
       and exists (select 1 from public.push_subscriptions ps where ps.user_id = se.user_id)
  loop
    local_now := now() at time zone s.timezone;
    today := local_now::date;
    t := local_now::time;
    continue when today < s.start_date;
    continue when exists (select 1 from public.posts p where p.series_id = s.id and p.local_date = today);
    continue when public.series_missed_days(s) > s.grace_days;

    select count(*) into done from public.posts p where p.series_id = s.id;
    continue when done >= s.total_days;

    week_no := (today - s.start_date) / 7;
    if s.frequency = 'weekly' then
      select count(*) into week_done from public.posts p
       where p.series_id = s.id
         and p.local_date >= s.start_date + week_no * 7
         and p.local_date < s.start_date + (week_no + 1) * 7;
      continue when week_done >= s.per_week;
      days_left_in_week := 7 - ((today - s.start_date) % 7);
    end if;

    k := null;
    if t >= s.reminder_time and t < s.reminder_time + interval '3 hours' then
      k := 'reminder';
    elsif s.evening_nudge and t >= time '20:00' and t < time '23:00'
          and (s.frequency = 'daily' or days_left_in_week <= s.per_week - week_done) then
      k := 'nudge';
    end if;
    continue when k is null;

    insert into public.reminder_log (series_id, local_date, kind) values (s.id, today, k)
    on conflict do nothing;
    continue when not found;

    user_id := s.user_id;
    series_id := s.id;
    kind := k;
    if s.frequency = 'weekly' then
      title := format('%s: %s of %s this week', s.name, week_done, s.per_week);
    else
      title := format('Day %s of %s', done + 1, s.name);
    end if;
    if k = 'reminder' then
      body := case when s.reason <> '' then format('Reason: %s. Tap to post today''s photo.', s.reason)
                   else 'Tap to post today''s photo.' end;
    else
      body := 'Still time to post today''s photo. Don''t break the streak!';
    end if;
    return next;
  end loop;
end;
$$;

-- In-app notifications not yet sent to phones. Each is returned once.
create or replace function public.pending_push_notifications()
returns table (user_id uuid, title text, body text, url text)
language sql
security definer
set search_path = public
as $$
  with picked as (
    update public.notifications n
       set pushed_at = now()
     where n.pushed_at is null
       and n.created_at > now() - interval '1 day'
    returning n.*
  )
  select
    p.user_id,
    'Tickbox',
    case p.kind
      when 'high_five' then a.display_name || ' gave you a high five 🙌'
      when 'congrats' then a.display_name || ' congratulated you on finishing ' || coalesce(s.name, 'your series') || ' 🎉'
      when 'follow_request' then a.display_name || ' wants to follow you'
      when 'follow' then a.display_name || ' started following you'
      when 'follow_accepted' then a.display_name || ' accepted your follow request'
    end,
    case when p.kind = 'follow_request' then '/friends' else '/notifications' end
  from picked p
  join public.profiles a on a.id = p.actor_id
  left join public.series s on s.id = p.series_id
  where exists (select 1 from public.push_subscriptions ps where ps.user_id = p.user_id);
$$;

revoke all on function public.reminders_due() from public, anon, authenticated;
revoke all on function public.pending_push_notifications() from public, anon, authenticated;
grant execute on function public.reminders_due() to service_role;
grant execute on function public.pending_push_notifications() to service_role;
