-- High fives (reactions on photos, like kudos) and in-app notifications.
--
-- * Anyone who can see a photo can give it one high five (not on their own photos).
-- * Notifications are created by the database for: high fives on your photos,
--   congratulations on your finished series (if you have that turned on),
--   follow requests, new followers, and accepted requests.
-- * You only ever see your own notifications.

create table if not exists public.high_fives (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('high_five', 'congrats', 'follow_request', 'follow', 'follow_accepted')),
  post_id uuid references public.posts (id) on delete cascade,
  series_id uuid references public.series (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- Can the signed-in user see this photo?
create or replace function public.can_view_post(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.posts p
     where p.id = pid and (p.user_id = auth.uid() or public.can_view_series(p.series_id))
  );
$$;

alter table public.high_fives enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "see high fives on visible photos" on public.high_fives;
create policy "see high fives on visible photos" on public.high_fives
  for select to authenticated using (public.can_view_post(post_id));

drop policy if exists "high five a visible photo" on public.high_fives;
create policy "high five a visible photo" on public.high_fives
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.can_view_post(post_id)
    and not exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid())
  );

drop policy if exists "take back a high five" on public.high_fives;
create policy "take back a high five" on public.high_fives
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "see own notifications" on public.notifications;
create policy "see own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "mark own notifications read" on public.notifications;
create policy "mark own notifications read" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "clear own notifications" on public.notifications;
create policy "clear own notifications" on public.notifications
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.high_fives, public.notifications from anon;
-- Only the read time can be changed by the app.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers that create notifications
-- ---------------------------------------------------------------------------
create or replace function public.notify_high_five()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  sid uuid;
begin
  select user_id, series_id into owner, sid from public.posts where id = coalesce(new.post_id, old.post_id);
  if tg_op = 'INSERT' then
    if owner is not null and owner <> new.user_id then
      insert into public.notifications (user_id, actor_id, kind, post_id, series_id)
      values (owner, new.user_id, 'high_five', new.post_id, sid);
    end if;
    return new;
  else
    delete from public.notifications
     where kind = 'high_five' and post_id = old.post_id and actor_id = old.user_id and user_id = owner;
    return old;
  end if;
end;
$$;

drop trigger if exists notify_high_five on public.high_fives;
create trigger notify_high_five
  after insert or delete on public.high_fives
  for each row execute function public.notify_high_five();

create or replace function public.notify_congrats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select s.user_id into owner from public.series s where s.id = new.series_id;
  if owner is not null and owner <> new.user_id
     and coalesce((select notify_congrats from public.profiles where id = owner), true) then
    insert into public.notifications (user_id, actor_id, kind, series_id)
    values (owner, new.user_id, 'congrats', new.series_id);
  end if;
  return new;
end;
$$;

drop trigger if exists notify_congrats on public.congrats;
create trigger notify_congrats
  after insert on public.congrats
  for each row execute function public.notify_congrats();

create or replace function public.notify_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind)
    values (new.followee_id, new.follower_id, case when new.status = 'pending' then 'follow_request' else 'follow' end);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    insert into public.notifications (user_id, actor_id, kind)
    values (new.follower_id, new.followee_id, 'follow_accepted');
    -- The request has been dealt with, so tidy it away.
    delete from public.notifications
     where user_id = new.followee_id and actor_id = new.follower_id and kind = 'follow_request';
  end if;
  return new;
end;
$$;

drop trigger if exists notify_follow on public.follows;
create trigger notify_follow
  after insert or update on public.follows
  for each row execute function public.notify_follow();
