-- Comments on photos, profile stats, and group challenges.

-- ===========================================================================
-- Comments
-- ===========================================================================
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

alter table public.comments enable row level security;

drop policy if exists "see comments on visible photos" on public.comments;
create policy "see comments on visible photos" on public.comments
  for select to authenticated using (public.can_view_post(post_id));
drop policy if exists "comment on a visible photo" on public.comments;
create policy "comment on a visible photo" on public.comments
  for insert to authenticated with check (user_id = auth.uid() and public.can_view_post(post_id));
-- You can delete your own comments, and any comment on your own photo.
drop policy if exists "delete own comments or comments on own photos" on public.comments;
create policy "delete own comments or comments on own photos" on public.comments
  for delete to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid())
  );
revoke all on public.comments from anon;
revoke update on public.comments from authenticated;

-- ===========================================================================
-- Notifications: new kinds (comment, someone joined your challenge) + preview
-- ===========================================================================
alter table public.notifications add column if not exists preview text;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('high_five', 'congrats', 'follow_request', 'follow', 'follow_accepted', 'comment', 'challenge_join'));

create or replace function public.notify_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  sid uuid;
begin
  select user_id, series_id into owner, sid from public.posts where id = new.post_id;
  if owner is not null and owner <> new.user_id then
    insert into public.notifications (user_id, actor_id, kind, post_id, series_id, preview)
    values (owner, new.user_id, 'comment', new.post_id, sid, left(new.body, 80));
  end if;
  return new;
end;
$$;

drop trigger if exists notify_comment on public.comments;
create trigger notify_comment
  after insert on public.comments
  for each row execute function public.notify_comment();

-- ===========================================================================
-- Profile stats: totals only, never which past series they were.
-- Visible to you, and to people who can see your profile's activity.
-- ===========================================================================
create or replace function public.profile_stats(target uuid)
returns table (series_finished int, longest_streak int, total_photos int)
language sql
stable
security definer
set search_path = public
as $$
  with allowed as (select public.can_view_user(target) as ok),
  d as (select distinct local_date from public.posts where user_id = target),
  g as (select local_date - (row_number() over (order by local_date))::int as grp from d),
  runs as (select count(*) as n from g group by grp)
  select
    (select count(*)::int from public.series where user_id = target and status = 'completed'),
    coalesce((select max(n)::int from runs), 0),
    (select count(*)::int from public.posts where user_id = target)
  where (select ok from allowed);
$$;

revoke all on function public.profile_stats(uuid) from public, anon;
grant execute on function public.profile_stats(uuid) to authenticated;

-- ===========================================================================
-- Group challenges
-- ===========================================================================
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  per_week int not null default 7 check (per_week between 1 and 7),
  total_days int not null check (total_days between 1 and 365),
  start_date date not null,
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_at timestamptz not null default now()
);

alter table public.series add column if not exists challenge_id uuid references public.challenges (id) on delete set null;
create unique index if not exists series_one_active_per_challenge
  on public.series (user_id, challenge_id) where challenge_id is not null and status = 'active';

-- Are you taking part in this challenge (now or before)?
create or replace function public.is_challenge_member(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select cid is not null and exists (
    select 1 from public.series s where s.challenge_id = cid and s.user_id = auth.uid()
  );
$$;

alter table public.challenges enable row level security;
drop policy if exists "see challenges you are in" on public.challenges;
create policy "see challenges you are in" on public.challenges
  for select to authenticated using (created_by = auth.uid() or public.is_challenge_member(id));
drop policy if exists "create a challenge" on public.challenges;
create policy "create a challenge" on public.challenges
  for insert to authenticated with check (created_by = auth.uid());
revoke all on public.challenges from anon;
revoke update on public.challenges from authenticated;

create or replace function public.challenges_before_insert()
returns trigger
language plpgsql
as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  new.invite_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  if new.frequency = 'weekly' then
    if new.per_week not between 1 and 6 then raise exception 'Weekly challenges are 1 to 6 times a week'; end if;
  else
    new.frequency := 'daily';
    new.per_week := 7;
  end if;
  if new.start_date < current_date - 1 or new.start_date > current_date + 31 then
    new.start_date := current_date;
  end if;
  return new;
end;
$$;

drop trigger if exists challenges_before_insert on public.challenges;
create trigger challenges_before_insert
  before insert on public.challenges
  for each row execute function public.challenges_before_insert();

-- Series insert: same rules as before, plus challenge series copy the
-- challenge's settings. Only the creator can add a series to a challenge
-- directly; everyone else joins through join_challenge().
create or replace function public.series_before_insert()
returns trigger
language plpgsql
as $$
declare
  today date;
  c public.challenges;
begin
  if not exists (select 1 from pg_timezone_names where name = new.timezone) then
    new.timezone := 'UTC';
  end if;
  today := public.series_today(new.timezone);

  if new.challenge_id is not null then
    select * into c from public.challenges where id = new.challenge_id;
    if not found then
      raise exception 'Challenge not found';
    end if;
    if c.created_by <> auth.uid() and coalesce(current_setting('tickbox.joining', true), '') <> c.id::text then
      raise exception 'Join a challenge with its invite link';
    end if;
    new.name := c.name;
    new.total_days := c.total_days;
    new.frequency := c.frequency;
    new.per_week := c.per_week;
    new.start_date := c.start_date;
  end if;

  if new.start_date is null or new.start_date < today or new.start_date > today + 31 then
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

-- The challenge a series belongs to can't be changed afterwards.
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
       or new.challenge_id is distinct from old.challenge_id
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

-- What the invite link shows before you join.
create or replace function public.challenge_preview(code text)
returns table (id uuid, name text, frequency text, per_week int, total_days int, start_date date,
               creator text, members int, joined boolean)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.frequency, c.per_week, c.total_days, c.start_date,
         p.display_name,
         (select count(distinct s.user_id)::int from public.series s where s.challenge_id = c.id and s.status <> 'ended_early'),
         exists (select 1 from public.series s where s.challenge_id = c.id and s.user_id = auth.uid() and s.status = 'active')
    from public.challenges c
    join public.profiles p on p.id = c.created_by
   where c.invite_code = code and auth.uid() is not null;
$$;
revoke all on function public.challenge_preview(text) from public, anon;
grant execute on function public.challenge_preview(text) to authenticated;

-- Join a challenge from its invite link: creates your own series for it.
create or replace function public.join_challenge(code text, tz text, remind time, why text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.challenges;
  existing uuid;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  select * into c from public.challenges where invite_code = code;
  if not found then raise exception 'This invite link is not valid'; end if;
  select id into existing from public.series
   where challenge_id = c.id and user_id = auth.uid() and status = 'active';
  if existing is not null then return existing; end if;

  perform set_config('tickbox.joining', c.id::text, true);
  insert into public.series (name, total_days, timezone, reminder_time, reason, challenge_id, frequency, per_week, start_date)
  values (c.name, c.total_days, coalesce(tz, 'UTC'), coalesce(remind, time '07:00'), left(coalesce(why, ''), 200),
          c.id, c.frequency, c.per_week, c.start_date)
  returning id into new_id;
  perform set_config('tickbox.joining', '', true);

  if c.created_by <> auth.uid() then
    insert into public.notifications (user_id, actor_id, kind, series_id)
    values (c.created_by, auth.uid(), 'challenge_join', new_id);
  end if;
  return new_id;
end;
$$;
revoke all on function public.join_challenge(text, text, time, text) from public, anon;
grant execute on function public.join_challenge(text, text, time, text) to authenticated;

-- Members of a challenge can see each other's current series in it (and
-- its photos), even if they don't follow each other. Past series stay private.
drop policy if exists "see own or visible current series" on public.series;
create policy "see own or visible current series" on public.series
  for select to authenticated using (
    user_id = auth.uid()
    or (public.series_is_current(status, completed_at)
        and (public.can_view_user(user_id) or public.is_challenge_member(challenge_id)))
  );

create or replace function public.can_view_series(sid uuid)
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
         or (public.series_is_current(s.status, s.completed_at)
             and (public.can_view_user(s.user_id) or public.is_challenge_member(s.challenge_id)))
       )
  );
$$;

-- Phone alerts for the new kinds.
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
      when 'comment' then a.display_name || ' commented: ' || coalesce(p.preview, '')
      when 'challenge_join' then a.display_name || ' joined ' || coalesce(s.name, 'your challenge')
    end,
    case when p.kind = 'follow_request' then '/friends'
         when p.kind in ('comment', 'challenge_join') and p.series_id is not null then '/series/' || p.series_id
         else '/notifications' end
  from picked p
  join public.profiles a on a.id = p.actor_id
  left join public.series s on s.id = p.series_id
  where exists (select 1 from public.push_subscriptions ps where ps.user_id = p.user_id);
$$;
revoke all on function public.pending_push_notifications() from public, anon, authenticated;
grant execute on function public.pending_push_notifications() to service_role;
