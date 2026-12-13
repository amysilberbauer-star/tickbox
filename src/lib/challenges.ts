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
