"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { RequireAuth } from "@/components/RequireAuth";
import { Header, Icon, Spinner } from "@/components/ui";

export default function StatsPage() {
  return (
    <RequireAuth>
      <Stats />
    </RequireAuth>
  );
}

type Data = {
  series_finished: number;
  longest_streak: number;
  total_photos: number;
  active: number;
  challenges: number;
  endedEarly: number;
};

function Stats() {
  const { profile } = useAuth();
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    if (!profile) return;
    let live = true;
    (async () => {
      const [{ data: st }, { data: series }] = await Promise.all([
        supabase.rpc("profile_stats", { target: profile.id }),
        supabase.from("series").select("status, challenge_id").eq("user_id", profile.id),
      ]);
      const s = ((st as Omit<Data, "active" | "challenges" | "endedEarly">[] | null) ?? [])[0];
      const list = (series as { status: string; challenge_id: string | null }[]) ?? [];
      if (live)
        setData({
          series_finished: s?.series_finished ?? 0,
          longest_streak: s?.longest_streak ?? 0,
          total_photos: s?.total_photos ?? 0,
          active: list.filter((x) => x.status === "active").length,
          challenges: new Set(list.map((x) => x.challenge_id).filter(Boolean)).size,
          endedEarly: list.filter((x) => x.status === "ended_early").length,
        });
    })();
    return () => {
      live = false;
    };
  }, [profile]);

  if (!data || !profile) return <Spinner />;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Your stats" back="/" />
      <div className="flex-1 space-y-3 px-5 pb-10">
        <Big value={data.total_photos} label={plural(data.total_photos, "photo taken", "photos taken")} emoji="📸" />
        <div className="grid grid-cols-2 gap-3">
          <Tile value={data.longest_streak} unit={plural(data.longest_streak, "day", "days")} label="Longest streak" emoji="🔥" />
          <Tile value={data.series_finished} label="Series finished" emoji="🏆" />
          <Tile value={data.active} label="Series on the go" emoji="⏳" />
          <Tile value={data.challenges} label={plural(data.challenges, "Group challenge", "Group challenges")} emoji="💪" />
        </div>
        {data.series_finished + data.endedEarly > 0 && (
          <p className="pt-1 text-center text-sm text-muted">
            You finished {data.series_finished} of {data.series_finished + data.endedEarly} series you&apos;ve wrapped up.
          </p>
        )}
        <p className="pt-2 text-xs text-muted">
          Friends who can see your profile see your photos, longest streak and series finished, but never which past series they
          came from.
        </p>
        <Link href={`/u/${profile.username}`} className="flex items-center justify-center pt-2 text-sm font-medium text-accent">
          See your profile <Icon.Chevron />
        </Link>
      </div>
    </main>
  );
}

function Big({ value, label, emoji }: { value: number; label: string; emoji: string }) {
  return (
    <div className="rounded-3xl border border-line bg-card p-5">
      <div className="text-2xl">{emoji}</div>
      <div className="mt-2 text-5xl font-bold tracking-tight text-accent">{value}</div>
      <div className="mt-1 text-sm text-muted">{label}</div>
    </div>
  );
}

function Tile({ value, unit, label, emoji }: { value: number; unit?: string; label: string; emoji: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="text-xl">{emoji}</div>
      <div className="mt-2 text-3xl font-bold text-accent">
        {value}
        {unit && <span className="ml-1 text-base font-semibold">{unit}</span>}
      </div>
      <div className="mt-0.5 text-xs text-muted">{label}</div>
    </div>
  );
}
