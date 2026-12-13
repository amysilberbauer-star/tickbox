"use client";

import { supabase } from "./supabase";
import { fetchProfiles } from "./social";
import type { Post, Profile, Series } from "./types";

export type Challenge = {
  id: string;
  created_by: string;
  name: string;
  frequency: "daily" | "weekly";
  per_week: number;
  total_days: number;
  start_date: string;
  invite_code: string;
};

export type ChallengePreview = {
  id: string;
  name: string;
  frequency: "daily" | "weekly";
  per_week: number;
  total_days: number;
  start_date: string;
  creator: string;
  members: number;
  joined: boolean;
};

export function inviteUrl(code: string) {
  return `${window.location.origin}/join/${code}`;
}

/** A challenge with everyone's current series in it, side by side. */
export async function fetchChallenge(id: string) {
  const { data: c } = await supabase.from("challenges").select("*").eq("id", id).maybeSingle();
  if (!c) return null;
  const { data: s } = await supabase.from("series").select("*").eq("challenge_id", id).order("created_at");
  const series = (s as Series[]) ?? [];
  const ids = series.map((x) => x.id);
  const [{ data: p }, people] = await Promise.all([
    ids.length ? supabase.from("posts").select("*").in("series_id", ids).order("day_number") : Promise.resolve({ data: [] }),
    fetchProfiles([...new Set(series.map((x) => x.user_id))]),
  ]);
  const posts = (p as Post[]) ?? [];
  const members = series
    .map((x) => ({ series: x, posts: posts.filter((q) => q.series_id === x.id), owner: people.get(x.user_id) }))
    .filter((m): m is { series: Series; posts: Post[]; owner: Profile } => !!m.owner);
  return { challenge: c as Challenge, members };
}

export async function previewChallenge(code: string): Promise<ChallengePreview | null> {
  const { data } = await supabase.rpc("challenge_preview", { code });
  return ((data as ChallengePreview[] | null) ?? [])[0] ?? null;
}

export async function joinChallenge(code: string, tz: string, remind: string, why: string): Promise<string> {
  const { data, error } = await supabase.rpc("join_challenge", { code, tz, remind, why });
  if (error) throw error;
  return data as string;
}

/** Where to go after signing in (e.g. back to an invite link). */
const NEXT_KEY = "tickbox-next";
export function rememberNext(path: string) {
  try {
    localStorage.setItem(NEXT_KEY, path);
  } catch {}
}
export function takeNext(): string {
  try {
    const p = localStorage.getItem(NEXT_KEY);
    localStorage.removeItem(NEXT_KEY);
    if (p && p.startsWith("/") && !p.startsWith("//")) return p;
  } catch {}
  return "/";
}

/** The group challenges I'm in (or finished recently), with everyone's progress. */
export async function fetchMyChallenges(me: string) {
  const { data: mine } = await supabase
    .from("series")
    .select("*")
    .eq("user_id", me)
    .not("challenge_id", "is", null)
    .order("created_at", { ascending: false });
  const mySeries = (mine as Series[]) ?? [];
  const ids = [...new Set(mySeries.map((s) => s.challenge_id!))];
  if (!ids.length) return [];
  const [{ data: cs }, { data: all }] = await Promise.all([
    supabase.from("challenges").select("*").in("id", ids),
    supabase.from("series").select("*").in("challenge_id", ids),
  ]);
  const series = (all as Series[]) ?? [];
  const sids = series.map((s) => s.id);
  const [{ data: p }, people] = await Promise.all([
    sids.length ? supabase.from("posts").select("*").in("series_id", sids).order("day_number") : Promise.resolve({ data: [] }),
    fetchProfiles([...new Set(series.map((s) => s.user_id))]),
  ]);
  const posts = (p as Post[]) ?? [];
  const challenges = new Map(((cs as Challenge[]) ?? []).map((c) => [c.id, c]));
  return ids
    .map((id) => {
      const challenge = challenges.get(id);
      if (!challenge) return null;
      const members = series
        .filter((s) => s.challenge_id === id && people.has(s.user_id))
        .map((s) => ({ series: s, posts: posts.filter((x) => x.series_id === s.id), owner: people.get(s.user_id)! }));
      const my = mySeries.find((s) => s.challenge_id === id)!;
      const last = Math.max(0, ...members.flatMap((m) => m.posts.map((x) => new Date(x.created_at).getTime())));
      return { challenge, members, my, last: last || new Date(my.created_at).getTime() };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => Number(b.my.status === "active") - Number(a.my.status === "active") || b.last - a.last);
}
