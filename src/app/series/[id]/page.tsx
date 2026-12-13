"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useSeries } from "@/lib/data";
import { dateRange, shortDate, startsLabel } from "@/lib/dates";
import { usePhotoUrls } from "@/lib/photos";
import { seriesProgress } from "@/lib/progress";
import { supabase } from "@/lib/supabase";
import { PhotoTile } from "@/components/Photo";
import { RequireAuth } from "@/components/RequireAuth";
import { ButtonLink, Card, Header, Icon, Spinner } from "@/components/ui";

export default function SeriesPage() {
  return (
    <RequireAuth>
      <SeriesDetail />
    </RequireAuth>
  );
}

function SeriesDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { series, posts, loading, missing, reload } = useSeries(id);
  const urls = usePhotoUrls(posts.map((p) => p.photo_path));
  const [confirmEnd, setConfirmEnd] = useState(false);

  if (loading) return <Spinner />;
  if (missing || !series)
    return (
      <main>
        <Header title="Series not found" back="/" />
        <p className="px-5 text-muted">This series doesn&apos;t exist or isn&apos;t shared with you.</p>
      </main>
    );

  const mine = series.user_id === session?.user.id;
  const p = seriesProgress(series, posts);
  const active = series.status === "active";
  const pct = Math.round((p.done / p.total) * 100);

  async function endEarly() {
    await supabase.from("series").update({ status: "ended_early" }).eq("id", series!.id);
    setConfirmEnd(false);
    reload();
  }

  // Tiles: posted days, then today's slot, then the days still to come.
  const tiles: React.ReactNode[] = posts.map((post) => (
    <PhotoTile key={post.id} url={urls[post.photo_path]} label={`Day ${post.day_number} · ${shortDate(post.local_date)}`}>
      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-black">
        <Icon.Check size={12} />
      </span>
    </PhotoTile>
  ));
  if (active) {
    for (let d = p.done + 1; d <= p.total; d++) {
      const isToday = d === p.done + 1 && p.canPost && mine;
      const isLast = d === p.total;
      tiles.push(
        isToday ? (
          <Link key={d} href={`/series/${series.id}/post`}>
            <PhotoTile className="border-2 border-dashed border-accent">
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-accent">
                <Icon.Camera />
                Day {d} · Today
              </span>
            </PhotoTile>
          </Link>
        ) : (
          <PhotoTile key={d} className="opacity-60" label={isLast ? `Day ${d} · Finish` : `Day ${d}`} />
        ),
      );
    }
  }

  const lastDate = posts[posts.length - 1]?.local_date;

  return (
    <main className="flex flex-1 flex-col">
      <Header
        title={series.name}
        back="/"
        right={
          p.streak > 1 ? (
            <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-black">{p.streak} day streak</span>
          ) : undefined
        }
      />
      <div className="flex-1 space-y-5 px-5 pb-32">
        {series.reason && (
          <Card className="px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">Your reason</div>
            <div className="mt-1 text-[15px]">{series.reason}</div>
          </Card>
        )}

        <div>
          <div className="flex justify-between text-sm">
            <span className="font-medium">
              Day {p.done} of {p.total}
            </span>
            <span className="text-muted">
              {active && p.upcoming
                ? `${startsLabel(series.start_date, p.today)} · 1 grace day`
                : active
                ? `${p.toGo} ${p.toGo === 1 ? "day" : "days"} to go · ${p.graceLeft} grace ${p.graceLeft === 1 ? "day" : "days"} left`
                : series.status === "completed"
                  ? `Finished${lastDate ? ` · ${dateRange(posts[0].local_date, lastDate)}` : ""}`
                  : "Ended early"}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-card-2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {active && mine && p.upcoming && (
          <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent">
            {startsLabel(series.start_date, p.today)}. You can post your Day 1 photo from {shortDate(series.start_date)}.
          </p>
        )}

        {active && mine && p.postedToday && (
          <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent">Today&apos;s photo is in. See you tomorrow!</p>
        )}

        <div className="grid grid-cols-3 gap-2.5">{tiles}</div>

        {series.status === "completed" && mine && (
          <ButtonLink href={`/series/${series.id}/complete`} variant="outline">
            See celebration
          </ButtonLink>
        )}

        {active && mine && (
          <div className="pt-4 text-center">
            {confirmEnd ? (
              <div className="space-y-2">
                <p className="text-sm text-muted">End this series now? It moves to Past series under Ended early.</p>
                <div className="flex justify-center gap-4 text-sm font-semibold">
                  <button onClick={() => setConfirmEnd(false)}>Keep going</button>
                  <button onClick={endEarly} className="text-danger">
                    End series
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmEnd(true)} className="text-sm text-muted underline-offset-4 hover:underline">
                End series early
              </button>
            )}
          </div>
        )}
      </div>

      {active && mine && p.canPost && (
        <div className="safe-bottom fixed inset-x-0 bottom-0 mx-auto w-full max-w-md bg-gradient-to-t from-black via-black to-transparent px-5 pt-6">
          <ButtonLink href={`/series/${series.id}/post`}>Post Day {p.done + 1} photo</ButtonLink>
        </div>
      )}
      {!active && series.status === "ended_early" && mine && (
        <div className="px-5 pb-8">
          <button onClick={() => router.push("/new")} className="w-full text-center text-sm font-semibold text-accent">
            Start a new series
          </button>
        </div>
      )}
    </main>
  );
}
