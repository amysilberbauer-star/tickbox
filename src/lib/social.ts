"use client";

import { seriesProgress } from "./progress";
import { supabase } from "./supabase";
import type { Post, Profile, Series } from "./types";

export type FollowStatus = "none" | "pending" | "accepted";

export type FeedItem = {
  series: Series;
  posts: Post[];
  owner: Profile;
  congrats: { user_id: string }[];
  /** Who gave the newest photo a high five. */
  highFives: string[];
  /** Comments on the newest photo. */
  commentCount: number;
};

/** Who I follow (and whether it's accepted) and who follows me. */
export async function fetchFollows(me: string) {
  const { data } = await supabase.from("follows").select("follower_id, followee_id, status");
  const rows = data ?? [];
  const following = new Map<string, FollowStatus>();
  const followers = new Map<string, FollowStatus>();
  for (const r of rows) {
    if (r.follower_id === me) following.set(r.followee_id, r.status as FollowStatus);
    if (r.followee_id === me) followers.set(r.follower_id, r.status as FollowStatus);
  }
  return { following, followers };
}

/** Follow someone. Public accounts are followed at once; private ones get a request. */
export async function follow(me: string, target: string): Promise<FollowStatus> {
  const { data, error } = await supabase
    .from("follows")
    .insert({ follower_id: me, followee_id: target })
    .select("status")
    .single();
  if (error) throw error;
  return data.status as FollowStatus;
}

export async function unfollow(me: string, target: string) {
  await supabase.from("follows").delete().eq("follower_id", me).eq("followee_id", target);
}

export async function approveRequest(me: string, follower: string) {
  await supabase.from("follows").update({ status: "accepted" }).eq("follower_id", follower).eq("followee_id", me);
}

export async function declineRequest(me: string, follower: string) {
  await supabase.from("follows").delete().eq("follower_id", follower).eq("followee_id", me);
}

export async function fetchProfiles(ids: string[]): Promise<Map<string, Profile>> {
  if (!ids.length) return new Map();
  const { data } = await supabase.from("profiles").select("*").in("id", ids);
  return new Map(((data as Profile[]) ?? []).map((p) => [p.id, p]));
}

export async function searchProfiles(me: string, q: string): Promise<Profile[]> {
  const term = q.trim().replace(/^@/, "").replace(/[%,()*\\]/g, "");
  if (term.length < 2) return [];
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .or(`username.ilike.%${term}%,display_name.ilike.%${term}%`)
    .neq("id", me)
    .limit(20);
  return (data as Profile[]) ?? [];
}

/**
 * Series that are "current" for each of these people and that I'm allowed to
 * see (the database hides private accounts and past series), with posts.
 */
export async function fetchCurrentSeries(userIds: string[]) {
  if (!userIds.length) return [];
  const { data: series } = await supabase
    .from("series")
    .select("*")
    .in("user_id", userIds)
    .in("status", ["active", "completed"])
    .order("created_at", { ascending: false });
  const weekAgo = Date.now() - 7 * 86400000;
  const list = ((series as Series[]) ?? []).filter(
    (s) => s.status === "active" || new Date(s.completed_at ?? 0).getTime() > weekAgo,
  );
  if (!list.length) return [];
  const ids = list.map((s) => s.id);
  const [{ data: posts }, { data: congrats }] = await Promise.all([
    supabase.from("posts").select("*").in("series_id", ids).order("day_number"),
    supabase.from("congrats").select("series_id, user_id").in("series_id", ids),
  ]);
  const rows = list.map((s) => ({
    series: s,
    posts: ((posts as Post[]) ?? []).filter((p) => p.series_id === s.id),
    congrats: (congrats ?? []).filter((c) => c.series_id === s.id),
  }));
  const latestIds = rows.map((r) => r.posts[r.posts.length - 1]?.id).filter(Boolean) as string[];
  const [{ data: fives }, { data: comments }] = latestIds.length
    ? await Promise.all([
        supabase.from("high_fives").select("post_id, user_id").in("post_id", latestIds),
        supabase.from("comments").select("post_id").in("post_id", latestIds),
      ])
    : [{ data: [] }, { data: [] }];
  return rows.map((r) => {
    const latest = r.posts[r.posts.length - 1]?.id;
    return {
      ...r,
      highFives: (fives ?? []).filter((f) => f.post_id === latest).map((f) => f.user_id),
      commentCount: (comments ?? []).filter((c) => c.post_id === latest).length,
    };
  });
}

/**
 * My feed: my own current series, those of people I follow, and the series of
 * everyone in my group challenges.
 */
export async function fetchFeed(me: Profile): Promise<FeedItem[]> {
  const { following } = await fetchFollows(me.id);
  const friends = [...following].filter(([, s]) => s === "accepted").map(([id]) => id);
  const { data: mine } = await supabase
    .from("series")
    .select("challenge_id")
    .eq("user_id", me.id)
    .not("challenge_id", "is", null);
  const challengeIds = [...new Set((mine ?? []).map((r) => r.challenge_id as string))];
  const { data: members } = challengeIds.length
    ? await supabase.from("series").select("user_id").in("challenge_id", challengeIds)
    : { data: [] };
  const known = new Set([me.id, ...friends]);
  const others = [...new Set((members ?? []).map((r) => r.user_id as string))].filter((id) => !known.has(id));
  const [rows, owners] = await Promise.all([
    fetchCurrentSeries([me.id, ...friends, ...others]),
    fetchProfiles([...friends, ...others]),
  ]);
  owners.set(me.id, me);
  const otherSet = new Set(others);
  return (
    rows
      .filter((r) => owners.has(r.series.user_id))
      // People I only know through a challenge: just show their challenge series.
      .filter((r) => !otherSet.has(r.series.user_id) || challengeIds.includes(r.series.challenge_id ?? ""))
      .map((r) => ({ ...r, owner: owners.get(r.series.user_id)! }))
      // My own personal series always come first. Everything else, including
      // group challenges (mine too), is ordered by newest photo.
      .sort((a, b) => {
        const pinA = a.owner.id === me.id && !a.series.challenge_id ? 0 : 1;
        const pinB = b.owner.id === me.id && !b.series.challenge_id ? 0 : 1;
        return pinA - pinB || lastActivity(b) - lastActivity(a);
      })
  );
}

function lastActivity(i: { series: Series; posts: Post[] }) {
  const last = i.posts[i.posts.length - 1];
  return new Date(last?.created_at ?? i.series.completed_at ?? i.series.created_at).getTime();
}

export async function congratulate(seriesId: string) {
  const { error } = await supabase.from("congrats").insert({ series_id: seriesId });
  if (error && error.code !== "23505") throw error;
}

export async function uncongratulate(me: string, seriesId: string) {
  await supabase.from("congrats").delete().eq("series_id", seriesId).eq("user_id", me);
}

/** "Walk series · Day 5 of 7" for someone's most recent current series. */
export function activityLine(rows: { series: Series; posts: Post[] }[]): string {
  const s = rows[0];
  if (!s) return "";
  if (s.series.status === "completed") return `${s.series.name} · finished`;
  if (s.series.frequency === "weekly") {
    const p = seriesProgress(s.series, s.posts);
    return `${s.series.name} · Week ${p.week} of ${p.weeks}`;
  }
  return `${s.series.name} · Day ${s.posts.length} of ${s.series.total_days}`;
}

export async function giveHighFive(postId: string) {
  const { error } = await supabase.from("high_fives").insert({ post_id: postId });
  if (error && error.code !== "23505") throw error;
}

export async function takeBackHighFive(me: string, postId: string) {
  await supabase.from("high_fives").delete().eq("post_id", postId).eq("user_id", me);
}

export type Notification = {
  id: string;
  kind: "high_five" | "congrats" | "follow_request" | "follow" | "follow_accepted" | "comment" | "challenge_join" | "grace_used" | "ended_early" | "group_post";
  actor_id: string;
  post_id: string | null;
  series_id: string | null;
  created_at: string;
  read_at: string | null;
  preview: string | null;
};

export async function unreadCount(): Promise<number> {
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

export async function fetchNotifications() {
  const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(60);
  const list = (data as Notification[]) ?? [];
  const seriesIds = [...new Set(list.map((n) => n.series_id).filter(Boolean))] as string[];
  const postIds = [...new Set(list.map((n) => n.post_id).filter(Boolean))] as string[];
  const [actors, { data: series }, { data: posts }] = await Promise.all([
    fetchProfiles([...new Set(list.map((n) => n.actor_id))]),
    seriesIds.length ? supabase.from("series").select("*").in("id", seriesIds) : Promise.resolve({ data: [] }),
    postIds.length ? supabase.from("posts").select("id, day_number, local_date").in("id", postIds) : Promise.resolve({ data: [] }),
  ]);
  return {
    list,
    actors,
    series: new Map((series ?? []).map((s: { id: string; name: string; frequency: string; challenge_id: string | null }) => [s.id, s])),
    posts: new Map((posts ?? []).map((p: { id: string; day_number: number; local_date: string }) => [p.id, p])),
  };
}

export async function markAllRead() {
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
}

export type Comment = { id: string; post_id: string; user_id: string; body: string; created_at: string };

export async function fetchComments(postId: string) {
  const { data } = await supabase.from("comments").select("*").eq("post_id", postId).order("created_at");
  const list = (data as Comment[]) ?? [];
  const people = await fetchProfiles([...new Set(list.map((c) => c.user_id))]);
  return { list, people };
}

export async function addComment(postId: string, body: string) {
  const { data, error } = await supabase.from("comments").insert({ post_id: postId, body: body.trim() }).select().single();
  if (error) throw error;
  return data as Comment;
}

export async function deleteComment(id: string) {
  await supabase.from("comments").delete().eq("id", id);
}

export async function fetchHighFives(postId: string) {
  const { data } = await supabase.from("high_fives").select("user_id").eq("post_id", postId);
  return (data ?? []).map((r) => r.user_id as string);
}

// --- Blocking and reporting

export async function blockUser(target: string) {
  const { error } = await supabase.rpc("block_user", { target });
  if (error) throw error;
}

export async function unblockUser(target: string) {
  const { error } = await supabase.rpc("unblock_user", { target });
  if (error) throw error;
}

export async function iBlocked(target: string) {
  const { data } = await supabase.from("blocks").select("blocked_id").eq("blocked_id", target).maybeSingle();
  return !!data;
}

export async function fetchBlocked(): Promise<Profile[]> {
  const { data } = await supabase.from("blocks").select("blocked_id").order("created_at", { ascending: false });
  const ids = (data ?? []).map((b) => b.blocked_id as string);
  const people = await fetchProfiles(ids);
  return ids.map((id) => people.get(id)).filter(Boolean) as Profile[];
}

export type ReportReason = "spam" | "harassment" | "inappropriate" | "other";

export async function report(target: { postId?: string; commentId?: string }, reason: ReportReason, details: string) {
  const { error } = await supabase.from("reports").insert({
    post_id: target.postId ?? null,
    comment_id: target.commentId ?? null,
    reason,
    details: details.trim().slice(0, 300),
  });
  if (error) throw error;
}
