-- Group post notices. Run after 20261217000000_missed_day_notices.sql.
--
-- When someone posts a photo in a group challenge, everyone else currently
-- in that challenge gets an in-app notification and a phone alert:
--   "Georgi posted Day 1 💪" / "Christmas challenge"
-- People who have blocked each other don't notify each other.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('high_five', 'congrats', 'follow_request', 'follow', 'follow_accepted',
                  'comment', 'challenge_join', 'grace_used', 'ended_early', 'group_post'));

create or replace function public.notify_group_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.series;
  what text;
begin
  select * into s from public.series where id = new.series_id;
  if s.challenge_id is null then
    return new;
  end if;
  what := case when s.frequency = 'weekly' then 'a photo' else 'Day ' || new.day_number end;
  insert into public.notifications (user_id, actor_id, kind, post_id, series_id, preview)
  select distinct m.user_id, new.user_id, 'group_post', new.id, new.series_id, what
    from public.series m
   where m.challenge_id = s.challenge_id
     and m.user_id <> new.user_id
     and m.status = 'active'
     and not public.blocked_between(m.user_id, new.user_id);
  return new;
end;
$$;

drop trigger if exists notify_group_post on public.posts;
create trigger notify_group_post
  after insert on public.posts
  for each row execute function public.notify_group_post();

revoke all on function public.notify_group_post() from public, anon, authenticated;

-- Phone alerts: same as before, plus group posts.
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
      when 'group_post' then a.display_name || ' posted ' || coalesce(p.preview, 'a photo') || ' 💪'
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
      when 'group_post' then coalesce(c.name, s.name, 'Your group')
      else coalesce(p.preview, '')
    end,
    case when p.kind = 'follow_request' then '/friends'
         when p.kind = 'group_post' and s.challenge_id is not null then '/challenge/' || s.challenge_id
         when p.kind in ('comment', 'challenge_join', 'grace_used', 'ended_early') and p.series_id is not null
           then '/series/' || p.series_id
         else '/notifications' end
  from picked p
  join public.profiles a on a.id = p.actor_id
  left join public.series s on s.id = p.series_id
  left join public.challenges c on c.id = s.challenge_id
  where exists (select 1 from public.push_subscriptions ps where ps.user_id = p.user_id);
$$;

revoke all on function public.pending_push_notifications() from public, anon, authenticated;
grant execute on function public.pending_push_notifications() to service_role;
