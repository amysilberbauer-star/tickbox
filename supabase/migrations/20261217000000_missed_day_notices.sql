-- Missed-day notices. Run after 20261213250000_safety.sql.
--
-- The morning after someone misses a day (or falls short in a week, for
-- weekly series) they get an in-app notification and a phone alert that says
-- what happened and explains the rule:
--   * First miss: "you've used your 1 grace day. Miss another and it ends early."
--   * Second miss: the series ends early, with a note on why.
-- The scheduled job (every 5 minutes) calls check_missed_days() through the
-- app's server, the same way as reminders.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('high_five', 'congrats', 'follow_request', 'follow', 'follow_accepted',
                  'comment', 'challenge_join', 'grace_used', 'ended_early'));
-- Missed-day messages are longer than a comment preview.
alter table public.notifications alter column preview type text;

-- One notice per series per missed count.
create table if not exists public.miss_log (
  series_id uuid not null references public.series (id) on delete cascade,
  missed int not null,
  sent_at timestamptz not null default now(),
  primary key (series_id, missed)
);
alter table public.miss_log enable row level security;
revoke all on public.miss_log from anon, authenticated;

-- The text of a missed-day notice.
create or replace function public.miss_message(s public.series, ended boolean)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today date := public.series_today(s.timezone);
  week_no int;
  last_week int;
  grace text;
begin
  if s.frequency = 'weekly' then
    grace := case when s.grace_days = 1 then '1 grace week' else s.grace_days || ' grace weeks' end;
    week_no := (today - s.start_date) / 7;
    select count(*) into last_week from public.posts p
     where p.series_id = s.id
       and p.local_date >= s.start_date + (week_no - 1) * 7
       and p.local_date < s.start_date + week_no * 7;
    if ended then
      return format('You posted %s of %s last week for %s, so it has ended early. Each series gets %s, and this was your second short week. It''s saved in Past series, and you can start a new one any time.',
                    last_week, s.per_week, s.name, grace);
    end if;
    return format('You posted %s of %s last week for %s, so you''ve used your %s and the series runs an extra week. Fall short another week and it ends early.',
                  last_week, s.per_week, s.name, grace);
  end if;

  grace := case when s.grace_days = 1 then '1 grace day' else s.grace_days || ' grace days' end;
  if ended then
    return format('You missed another day''s photo for %s, so it has ended early. Each series gets %s, and this was your second miss. It''s saved in Past series, and you can start a new one any time.',
                  s.name, grace);
  end if;
  return format('Your grace day covered %s on %s. Snap today''s photo to stay on track. Miss one more day and the series ends.',
                case when not exists (select 1 from public.posts p where p.series_id = s.id and p.local_date = today - 1)
                     then 'yesterday' else 'a missed day' end,
                s.name);
end;
$$;

-- When a series is ended early because of missed days (by the app on load,
-- by a post attempt, or by check_missed_days), tell its owner why. A series
-- someone ends themselves (from the app, as the signed-in user) gets no notice.
create or replace function public.notify_ended_early()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'ended_early' and old.status = 'active'
     and current_user not in ('authenticated', 'anon') then
    insert into public.miss_log (series_id, missed) values (new.id, new.grace_days + 1)
    on conflict do nothing;
    if found then
      insert into public.notifications (user_id, actor_id, kind, series_id, preview)
      values (new.user_id, new.user_id, 'ended_early', new.id, public.miss_message(new, true));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_ended_early on public.series;
create trigger notify_ended_early
  after update of status on public.series
  for each row execute function public.notify_ended_early();

-- Called by the scheduled job. From 7 am in the series' time zone it sends
-- the "grace used" notice once, and ends series that have missed too much
-- (the trigger above then sends the "ended early" notice).
create or replace function public.check_missed_days()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.series;
  missed int;
  n int := 0;
begin
  for s in select * from public.series where status = 'active' loop
    continue when (now() at time zone s.timezone)::time < time '07:00';
    missed := public.series_missed_days(s);
    continue when missed = 0;
    if missed > s.grace_days then
      update public.series set status = 'ended_early', ended_at = now() where id = s.id and status = 'active';
      n := n + 1;
    else
      insert into public.miss_log (series_id, missed) values (s.id, missed) on conflict do nothing;
      if found then
        insert into public.notifications (user_id, actor_id, kind, series_id, preview)
        values (s.user_id, s.user_id, 'grace_used', s.id, public.miss_message(s, false));
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end;
$$;

-- Phone alerts, now including missed-day notices.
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
    case p.kind
      when 'grace_used' then case when s.frequency = 'weekly' then 'You missed a week, but you''re still in it 💪' else 'You missed a day, but you''re still in it 💪' end
      when 'ended_early' then coalesce(s.name, 'Tickbox') || ' ended early'
      else 'Tickbox'
    end,
    case p.kind
      when 'high_five' then a.display_name || ' gave you a high five 🙌'
      when 'congrats' then a.display_name || ' congratulated you on finishing ' || coalesce(s.name, 'your series') || ' 🎉'
      when 'follow_request' then a.display_name || ' wants to follow you'
      when 'follow' then a.display_name || ' started following you'
      when 'follow_accepted' then a.display_name || ' accepted your follow request'
      when 'comment' then a.display_name || ' commented: ' || coalesce(p.preview, '')
      when 'challenge_join' then a.display_name || ' joined ' || coalesce(s.name, 'your challenge')
      else coalesce(p.preview, '')
    end,
    case when p.kind = 'follow_request' then '/friends'
         when p.kind in ('comment', 'challenge_join', 'grace_used', 'ended_early') and p.series_id is not null
           then '/series/' || p.series_id
         else '/notifications' end
  from picked p
  join public.profiles a on a.id = p.actor_id
  left join public.series s on s.id = p.series_id
  where exists (select 1 from public.push_subscriptions ps where ps.user_id = p.user_id);
$$;

-- Server only.
revoke all on function public.check_missed_days() from public, anon, authenticated;
revoke all on function public.miss_message(public.series, boolean) from public, anon, authenticated;
revoke all on function public.pending_push_notifications() from public, anon, authenticated;
grant execute on function public.check_missed_days() to service_role;
grant execute on function public.miss_message(public.series, boolean) to service_role;
grant execute on function public.pending_push_notifications() to service_role;
