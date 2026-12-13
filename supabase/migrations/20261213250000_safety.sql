-- Safety pass: block people, report photos and comments, rate limits, and
-- tighter function permissions. Run after 20261213240000_comments_stats_challenges.sql.

-- ===========================================================================
-- Rate limits
-- ===========================================================================
-- One row per action. Only the database reads or writes this table.
create table if not exists public.rate_events (
  user_id uuid not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_idx on public.rate_events (user_id, kind, at desc);
alter table public.rate_events enable row level security;
revoke all on public.rate_events from anon, authenticated;

-- Raises an error if the signed-in user has done `what` at least `max_count`
-- times in the last `per`. Otherwise records this action. Does nothing for
-- the server itself (no signed-in user).
create or replace function public.check_rate(what text, max_count int, per interval)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  if (select count(*) from public.rate_events
       where user_id = me and kind = what and at > now() - per) >= max_count then
    raise exception 'You''re doing that a lot. Take a short break and try again later.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.rate_events (user_id, kind) values (me, what);
  -- Tidy up old rows now and then.
  if random() < 0.02 then
    delete from public.rate_events where user_id = me and at < now() - interval '2 days';
  end if;
end;
$$;

create or replace function public.rate_limit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- tg_argv: kind, max per short window, short window, max per day
  perform public.check_rate(tg_argv[0], tg_argv[1]::int, tg_argv[2]::interval);
  perform public.check_rate(tg_argv[0] || ':day', tg_argv[3]::int, interval '1 day');
  return new;
end;
$$;

drop trigger if exists rate_limit on public.comments;
create trigger rate_limit before insert on public.comments
  for each row execute function public.rate_limit_trigger('comment', '15', '5 minutes', '150');
drop trigger if exists rate_limit on public.high_fives;
create trigger rate_limit before insert on public.high_fives
  for each row execute function public.rate_limit_trigger('high_five', '60', '5 minutes', '500');
drop trigger if exists rate_limit on public.congrats;
create trigger rate_limit before insert on public.congrats
  for each row execute function public.rate_limit_trigger('congrats', '30', '5 minutes', '200');
drop trigger if exists rate_limit on public.follows;
create trigger rate_limit before insert on public.follows
  for each row execute function public.rate_limit_trigger('follow', '20', '10 minutes', '100');
drop trigger if exists rate_limit on public.challenges;
create trigger rate_limit before insert on public.challenges
  for each row execute function public.rate_limit_trigger('challenge', '5', '1 hour', '20');
drop trigger if exists rate_limit on public.series;
create trigger rate_limit before insert on public.series
  for each row execute function public.rate_limit_trigger('series', '10', '1 hour', '30');
drop trigger if exists rate_limit on public.push_subscriptions;
create trigger rate_limit before insert on public.push_subscriptions
  for each row execute function public.rate_limit_trigger('device', '10', '1 hour', '30');

-- ===========================================================================
-- Blocking
-- ===========================================================================
create table if not exists public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
drop policy if exists "see who you blocked" on public.blocks;
create policy "see who you blocked" on public.blocks
  for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "unblock" on public.blocks;
create policy "unblock" on public.blocks
  for delete to authenticated using (blocker_id = auth.uid());
-- Blocking goes through block_user() so the clean-up always happens.
revoke all on public.blocks from anon;
revoke insert, update on public.blocks from authenticated;

-- Has either person blocked the other?
create or replace function public.blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select a is not null and b is not null and exists (
    select 1 from public.blocks
     where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Has `a` blocked `b`?
create or replace function public.has_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.blocks where blocker_id = a and blocked_id = b);
$$;

create or replace function public.block_user(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Please log in'; end if;
  if target is null or target = me then raise exception 'You can''t block yourself'; end if;
  perform public.check_rate('block', 30, interval '1 day');
  insert into public.blocks (blocker_id, blocked_id) values (me, target) on conflict do nothing;
  -- Stop following each other, both ways.
  delete from public.follows
   where (follower_id = me and followee_id = target) or (follower_id = target and followee_id = me);
  -- Remove what they left on your photos, and what you left on theirs.
  delete from public.comments c using public.posts p
   where c.post_id = p.id and ((p.user_id = me and c.user_id = target) or (p.user_id = target and c.user_id = me));
  delete from public.high_fives h using public.posts p
   where h.post_id = p.id and ((p.user_id = me and h.user_id = target) or (p.user_id = target and h.user_id = me));
  delete from public.congrats g using public.series s
   where g.series_id = s.id and ((s.user_id = me and g.user_id = target) or (s.user_id = target and g.user_id = me));
  delete from public.notifications
   where (user_id = me and actor_id = target) or (user_id = target and actor_id = me);
end;
$$;

create or replace function public.unblock_user(target uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = target;
$$;

-- Visibility now respects blocks (both ways).
create or replace function public.can_view_user(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    target = auth.uid()
    or (
      not public.blocked_between(target, auth.uid())
      and (
        exists (select 1 from public.profiles p where p.id = target and not p.is_private)
        or exists (
          select 1 from public.follows f
           where f.follower_id = auth.uid() and f.followee_id = target and f.status = 'accepted'
        )
      )
    )
  );
$$;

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
             and not public.blocked_between(s.user_id, auth.uid())
             and (public.can_view_user(s.user_id) or public.is_challenge_member(s.challenge_id)))
       )
  );
$$;

drop policy if exists "see own or visible current series" on public.series;
create policy "see own or visible current series" on public.series
  for select to authenticated using (
    user_id = auth.uid()
    or (public.series_is_current(status, completed_at)
        and not public.blocked_between(user_id, auth.uid())
        and (public.can_view_user(user_id) or public.is_challenge_member(challenge_id)))
  );

-- Someone who blocked you disappears from search and profiles.
drop policy if exists "profiles readable by signed-in users" on public.profiles;
create policy "profiles readable by signed-in users" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or not public.has_blocked(id, auth.uid())
  );

-- No following across a block.
drop policy if exists "follow someone" on public.follows;
create policy "follow someone" on public.follows
  for insert to authenticated
  with check (follower_id = auth.uid() and not public.blocked_between(followee_id, auth.uid()));

-- Hide comments from people you've blocked or who blocked you.
drop policy if exists "see comments on visible photos" on public.comments;
create policy "see comments on visible photos" on public.comments
  for select to authenticated using (
    public.can_view_post(post_id) and not public.blocked_between(user_id, auth.uid())
  );
drop policy if exists "comment on a visible photo" on public.comments;
create policy "comment on a visible photo" on public.comments
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.can_view_post(post_id)
    and not exists (
      select 1 from public.posts p where p.id = post_id and public.blocked_between(p.user_id, auth.uid())
    )
  );

-- When a comment is deleted, so is its notification (it shows a preview).
create or replace function public.comment_deleted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notifications
   where kind = 'comment' and post_id = old.post_id and actor_id = old.user_id
     and preview = left(old.body, 80);
  return old;
end;
$$;
drop trigger if exists comment_deleted on public.comments;
create trigger comment_deleted after delete on public.comments
  for each row execute function public.comment_deleted();

-- Group challenges: can't see or join a challenge started by someone you've
-- blocked or who blocked you. Invite lookups are rate limited.
create or replace function public.challenge_preview(code text)
returns table (id uuid, name text, frequency text, per_week int, total_days int, start_date date,
               creator text, members int, joined boolean)
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  perform public.check_rate('invite_lookup', 30, interval '10 minutes');
  return query
  select c.id, c.name, c.frequency, c.per_week, c.total_days, c.start_date,
         p.display_name,
         (select count(distinct s.user_id)::int from public.series s where s.challenge_id = c.id and s.status <> 'ended_early'),
         exists (select 1 from public.series s where s.challenge_id = c.id and s.user_id = auth.uid() and s.status = 'active')
    from public.challenges c
    join public.profiles p on p.id = c.created_by
   where c.invite_code = code
     and not public.blocked_between(c.created_by, auth.uid());
end;
$$;
revoke all on function public.challenge_preview(text) from public, anon;
grant execute on function public.challenge_preview(text) to authenticated;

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
  perform public.check_rate('join', 10, interval '1 hour');
  select * into c from public.challenges where invite_code = code;
  if not found or public.blocked_between(c.created_by, auth.uid()) then
    raise exception 'This invite link is not valid';
  end if;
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

-- ===========================================================================
-- Reports
-- ===========================================================================
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  post_id uuid references public.posts (id) on delete set null,
  comment_id uuid references public.comments (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  details text not null default '' check (char_length(details) <= 300),
  -- Filled in by the database so you can still see what was reported if it
  -- gets deleted.
  reported_user_id uuid,
  reported_username text,
  comment_text text,
  photo_path text,
  status text not null default 'open' check (status in ('open', 'reviewed', 'removed')),
  created_at timestamptz not null default now()
);
-- Points at a photo or a comment (both become empty if it's later deleted).
alter table public.reports drop constraint if exists reports_check;
alter table public.reports drop constraint if exists reports_one_target;
alter table public.reports add constraint reports_one_target
  check (post_id is null or comment_id is null);
alter table public.reports enable row level security;
drop policy if exists "report something you can see" on public.reports;
create policy "report something you can see" on public.reports
  for insert to authenticated with check (
    reporter_id = auth.uid()
    and (
      (post_id is not null and public.can_view_post(post_id))
      or (comment_id is not null and exists (
        select 1 from public.comments c where c.id = comment_id and public.can_view_post(c.post_id)))
    )
  );
drop policy if exists "see your own reports" on public.reports;
create policy "see your own reports" on public.reports
  for select to authenticated using (reporter_id = auth.uid());
revoke all on public.reports from anon;
revoke update, delete on public.reports from authenticated;

create or replace function public.reports_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.post_id is null) = (new.comment_id is null) then
    raise exception 'Report a photo or a comment';
  end if;
  perform public.check_rate('report', 20, interval '1 day');
  new.reporter_id := auth.uid();
  new.status := 'open';
  new.created_at := now();
  if new.comment_id is not null then
    select c.user_id, c.body into new.reported_user_id, new.comment_text
      from public.comments c where c.id = new.comment_id;
    new.post_id := null;
  else
    select p.user_id, p.photo_path into new.reported_user_id, new.photo_path
      from public.posts p where p.id = new.post_id;
  end if;
  select username into new.reported_username from public.profiles where id = new.reported_user_id;
  if new.reported_user_id = auth.uid() then
    raise exception 'You can''t report yourself';
  end if;
  return new;
end;
$$;
drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.reports_before_insert();

-- Amy's review list. Open it in Supabase: Table Editor > report_queue, or run
--   select * from report_queue;
-- in the SQL Editor. Not reachable from the app.
create or replace view public.report_queue as
  select r.created_at, r.status, r.reason, r.details,
         case when r.comment_id is not null or r.comment_text is not null then 'comment' else 'photo' end as what,
         r.reported_username, r.comment_text, r.photo_path,
         rp.username as reported_by,
         r.id as report_id, r.post_id, r.comment_id, r.reported_user_id
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
   order by (r.status = 'open') desc, r.created_at desc;
revoke all on public.report_queue from public, anon, authenticated;

-- ===========================================================================
-- Phone notification addresses must be real https push services
-- ===========================================================================
delete from public.push_subscriptions where endpoint !~ '^https://';
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_https;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_https
  check (endpoint ~ '^https://' and char_length(endpoint) <= 1000
         and char_length(p256dh) <= 200 and char_length(auth) <= 100);

-- ===========================================================================
-- Function permissions: anonymous visitors can only check if a username is
-- free. Signed-in users can't call the server-only functions.
-- ===========================================================================
do $$
declare
  f record;
begin
  -- Tickbox's own functions only (not ones that came with extensions).
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proowner = (select oid from pg_roles where rolname = current_user)
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end;
$$;
grant execute on function public.username_available(text) to anon;
revoke execute on function public.reminders_due() from authenticated;
revoke execute on function public.pending_push_notifications() from authenticated;
revoke execute on function public.check_rate(text, int, interval) from authenticated;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges revoke execute on functions from public;
