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
  return list.map((s) => ({
    series: s,
    posts: ((posts as Post[]) ?? []).filter((p) => p.series_id === s.id),
    congrats: (congrats ?? []).filter((c) => c.series_id === s.id),
  }));
}

/** My feed: my own current series plus those of people I follow. */
export async function fetchFeed(me: Profile): Promise<FeedItem[]> {
  const { following } = await fetchFollows(me.id);
  const friends = [...following].filter(([, s]) => s === "accepted").map(([id]) => id);
  const [rows, owners] = await Promise.all([fetchCurrentSeries([me.id, ...friends]), fetchProfiles(friends)]);
  owners.set(me.id, me);
  return rows
    .filter((r) => owners.has(r.series.user_id))
    .map((r) => ({ ...r, owner: owners.get(r.series.user_id)! }))
    .sort((a, b) => lastActivity(b) - lastActivity(a));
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
