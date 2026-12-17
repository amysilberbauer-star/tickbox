"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Activity, PostRun } from "./types";

export const ACTIVITIES: { id: Activity; label: string; emoji: string }[] = [
  { id: "run", label: "Running", emoji: "🏃" },
  { id: "walk", label: "Walking", emoji: "🚶" },
  { id: "swim", label: "Swimming", emoji: "🏊" },
  { id: "ride", label: "Cycling", emoji: "🚴" },
  { id: "read", label: "Reading", emoji: "📖" },
];
/** Strava only has the sports. */
export const isSport = (a: Activity | null): a is Exclude<Activity, "read"> => !!a && a !== "read";
export const activityNoun = (a: Activity | null) =>
  a === "walk" ? "walk" : a === "swim" ? "swim" : a === "ride" ? "ride" : "run";

async function api(path: string, init?: RequestInit) {
  const { data } = await supabase.auth.getSession();
  return fetch(path, {
    ...init,
    headers: { ...(init?.headers ?? {}), authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
  });
}

export type StravaAccount = { athlete_name: string; connected_at: string } | null;

/** Your Strava connection, or null when you haven't connected. */
export function useStravaAccount(userId: string | undefined) {
  const [account, setAccount] = useState<StravaAccount | undefined>(undefined);
  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase.from("strava_accounts").select("athlete_name, connected_at").eq("user_id", userId).maybeSingle();
    setAccount((data as StravaAccount) ?? null);
  }, [userId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    // Coming back from Strava's page in another window.
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);
  return { account, reload: load };
}

export async function connectStrava() {
  const res = await api("/api/strava/connect");
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.url) throw new Error(j.error ?? "Couldn't open Strava. Try again.");
  window.location.href = j.url;
}

export async function disconnectStrava() {
  const res = await api("/api/strava/disconnect", { method: "POST" });
  if (!res.ok) throw new Error("Couldn't disconnect Strava. Try again.");
}

export type TodayRun = Omit<PostRun, "post_id" | "activity_id"> & { id: number };

export async function todaysRuns(seriesId: string): Promise<{ connected: boolean; runs: TodayRun[]; error?: string }> {
  const res = await api(`/api/strava/today?series=${encodeURIComponent(seriesId)}`);
  if (!res.ok) return { connected: true, runs: [], error: "Couldn't reach Strava just now." };
  return res.json();
}

export async function attachRun(postId: string, activityId: number) {
  const res = await api("/api/strava/attach", { method: "POST", body: JSON.stringify({ post_id: postId, activity_id: activityId }) });
  return res.ok;
}

/** Strava activities on your own posts, by post id. Friends' posts never have any. */
export function useMyRuns(postIds: string[], enabled: boolean) {
  const [runs, setRuns] = useState<Record<string, PostRun>>({});
  const key = postIds.join(",");
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    supabase
      .from("post_runs")
      .select("*")
      .in("post_id", key.split(","))
      .then(({ data }) => {
        if (live) setRuns(Object.fromEntries(((data as PostRun[]) ?? []).map((r) => [r.post_id, r])));
      });
    return () => {
      live = false;
    };
  }, [key, enabled]);
  return runs;
}
