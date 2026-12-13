"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Post, Series } from "./types";

export function useSeries(id: string | undefined) {
  const [series, setSeries] = useState<Series | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const [{ data: s }, { data: p }] = await Promise.all([
      supabase.from("series").select("*").eq("id", id).maybeSingle(),
      supabase.from("posts").select("*").eq("series_id", id).order("day_number"),
    ]);
    setSeries(s as Series | null);
    setPosts((p as Post[]) ?? []);
    setMissing(!s);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    // State is only set after the network calls resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return { series, posts, loading, missing, reload: load };
}

/** The signed-in user's series with their posts, newest first. */
export async function fetchMySeries(userId: string, statuses: string[]) {
  const { data: series } = await supabase
    .from("series")
    .select("*")
    .eq("user_id", userId)
    .in("status", statuses)
    .order("created_at", { ascending: false });
  const list = (series as Series[]) ?? [];
  if (!list.length) return [];
  const { data: posts } = await supabase
    .from("posts")
    .select("*")
    .in(
      "series_id",
      list.map((s) => s.id),
    )
    .order("day_number");
  return list.map((s) => ({ series: s, posts: ((posts as Post[]) ?? []).filter((p) => p.series_id === s.id) }));
}
