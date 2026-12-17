"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useSeries } from "@/lib/data";
import type { Post, Profile, Series } from "@/lib/types";
import { fetchProfiles } from "@/lib/social";
import { PhotoSheet } from "@/components/PhotoSheet";
import { addDays, dateRange, shortDate, startsLabel } from "@/lib/dates";
import { usePhotoUrls } from "@/lib/photos";
import { seriesProgress, weekIndex } from "@/lib/progress";
import { supabase } from "@/lib/supabase";
import { PhotoTile } from "@/components/Photo";
import { ReminderPrompt } from "@/components/ReminderPrompt";
import { ActivityPicker } from "@/components/ActivityPicker";
import { totalUpTo } from "@/components/RunStats";
import { useMyRuns } from "@/lib/strava";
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
  const runs = useMyRuns(
    posts.map((p) => p.id),
    !!series?.activity && series.user_id === session?.user.id,
  );
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [endError, setEndError] = useState("");
  const [open, setOpen] = useState<Post | null>(null);
  const [owner, setOwner] = useState<Profile | null>(null);
  const ownerId = series?.user_id;
  useEffect(() => {
    if (!ownerId) return;
    fetchProfiles([ownerId]).then((m) => setOwner(m.get(ownerId) ?? null));
  }, [ownerId]);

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
    setEndError("");
    const { error } = await supabase.from("series").update({ status: "ended_early" }).eq("id", series!.id);
    if (error) {
      setEndError(`Couldn't end the series: ${error.message}`);
      return;
    }
    setConfirmEnd(false);
    reload();
  }

  // Tiles: posted days, then today's slot, then the days still to come.
  const tiles: React.ReactNode[] = posts.map((post) => (
    <button key={post.id} onClick={() => setOpen(post)} aria-label={`Open Day ${post.day_number} photo`} className="block text-left">
      <PhotoTile url={urls[post.photo_path]} label={`Day ${post.day_number} · ${shortDate(post.local_date)}`}>
        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-black">
          <Icon.Check size={12} />
        </span>
      </PhotoTile>
    </button>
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
  const unit = p.weekly ? "week" : "day";
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  return (
    <main className="flex flex-1 flex-col">
      <Header
        title={series.name}
        back="/"
        right={
          p.streak > 1 ? (
            <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-black">
              {p.streak} {unit} streak
            </span>
          ) : undefined
        }
      />
      <div className="flex-1 space-y-5 px-5 pb-44">
        {series.reason && (
          <Card className="px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">Your reason</div>
            <div className="mt-1 text-[15px]">{series.reason}</div>
          </Card>
        )}

        <div>
          <div className="flex justify-between text-sm">
            <span className="font-medium">
              {p.weekly ? `Week ${p.week} of ${p.weeks}` : `Day ${p.done} of ${p.total}`}
            </span>
            <span className="text-muted">
              {active && p.upcoming
                ? `${startsLabel(series.start_date, p.today)} · 1 grace ${unit}`
                : active && p.weekly
                ? `${p.doneThisWeek} of ${series.per_week} this week · ${plural(p.graceLeft, "grace week")} left`
                : active
                ? `${plural(p.toGo, "day")} to go · ${plural(p.graceLeft, "grace day")} left`
                : series.status === "completed"
                  ? `Finished${lastDate ? ` · ${dateRange(posts[0].local_date, lastDate)}` : ""}`
                  : "Ended early"}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-card-2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {series.challenge_id && (
          <Link
            href={`/challenge/${series.challenge_id}`}
            className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3"
          >
            <span className="text-xl" aria-hidden>
              💪
            </span>
            <span className="flex-1 text-sm">
              <b>Group challenge.</b> See everyone&apos;s progress{mine ? " and invite friends" : ""}.
            </span>
            <Icon.Chevron />
          </Link>
        )}

        {active && mine && <ReminderPrompt time={series.reminder_time} />}

        {active && mine && p.upcoming && (
          <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent">
            {startsLabel(series.start_date, p.today)}. You can post your Day 1 photo from {shortDate(series.start_date)}.
          </p>
        )}

        {active && mine && p.postedToday && (
          <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent">
            {p.weekDone && p.done < p.total
              ? `That's ${series.per_week} this week. Week ${p.week + 1} starts ${shortDate(addDays(series.start_date, p.week * 7))}.`
              : "Today's photo is in. See you tomorrow!"}
          </p>
        )}
        {active && mine && p.weekly && p.weekDone && !p.postedToday && p.done < p.total && (
          <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent">
            This week&apos;s {series.per_week} are done. Week {p.week + 1} starts {shortDate(addDays(series.start_date, p.week * 7))}.
          </p>
        )}

        {p.weekly ? (
          <WeeklyGrid series={series} posts={posts} urls={urls} canPostToday={p.canPost && mine} onOpen={setOpen} />
        ) : (
          <div className="grid grid-cols-3 gap-2.5">{tiles}</div>
        )}

        {active && mine && <StatsSettings series={series} userId={session!.user.id} onSaved={reload} />}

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
                {endError && <p className="text-sm text-danger">{endError}</p>}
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
        <div className="pointer-events-none safe-bottom bottom-bar fixed inset-x-0 mx-auto w-full max-w-md bg-gradient-to-t [&>*]:pointer-events-auto from-black via-black to-transparent px-5 pt-6">
          <ButtonLink href={`/series/${series.id}/post`}>{p.weekly ? "Post today's photo" : `Post Day ${p.done + 1} photo`}</ButtonLink>
        </div>
      )}
      {!(active && mine && p.canPost) && (
        <div className="pointer-events-none safe-bottom bottom-bar fixed inset-x-0 mx-auto w-full max-w-md space-y-2 bg-gradient-to-t [&>*]:pointer-events-auto from-black via-black to-transparent px-5 pt-6">
          {!active && series.status === "ended_early" && mine && (
            <button onClick={() => router.push("/new")} className="w-full py-1 text-center text-sm font-semibold text-accent">
              Start a new series
            </button>
          )}
          <ButtonLink href="/" variant="outline">
            Back to home
          </ButtonLink>
        </div>
      )}
      {open && owner && session && (
        <PhotoSheet
          post={open}
          series={series}
          owner={owner}
          me={session.user.id}
          url={urls[open.photo_path]}
          onClose={() => setOpen(null)}
          run={runs[open.id]}
          totalMetres={totalUpTo(posts, open, runs, series.activity)}
        />
      )}
    </main>
  );
}

function WeeklyGrid({
  series,
  posts,
  urls,
  canPostToday,
  onOpen,
}: {
  series: Series;
  posts: Post[];
  urls: Record<string, string>;
  canPostToday: boolean;
  onOpen: (post: Post) => void;
}) {
  const p = seriesProgress(series, posts);
  const byWeek = new Map<number, Post[]>();
  for (const post of [...posts].sort((a, b) => a.local_date.localeCompare(b.local_date))) {
    const w = weekIndex(series, post.local_date);
    byWeek.set(w, [...(byWeek.get(w) ?? []), post]);
  }
  const current = p.week - 1;
  const lastPostWeek = Math.max(-1, ...byWeek.keys());
  const extra = Math.min(p.missed, series.grace_days);
  const count =
    series.status === "active" ? Math.max(p.weeks + extra, current + 1, lastPostWeek + 1) : lastPostWeek + 1;

  return (
    <div className="space-y-5">
      {Array.from({ length: Math.max(count, 1) }, (_, w) => {
        const list = byWeek.get(w) ?? [];
        const from = addDays(series.start_date, w * 7);
        const past = series.status !== "active" || w < current;
        const isCurrent = series.status === "active" && w === current && !p.upcoming;
        const hit = list.length >= series.per_week;
        const slots = Math.max(series.per_week, list.length);
        return (
          <section key={w}>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold">
                Week {w + 1}
                <span className="ml-2 font-normal text-muted">{dateRange(from, addDays(from, 6))}</span>
              </span>
              <span className={hit ? "font-semibold text-accent" : past ? "text-danger" : "text-muted"}>
                {list.length}/{series.per_week}
                {hit ? " ✓" : past ? " · short" : ""}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {Array.from({ length: slots }, (_, i) => {
                const post = list[i];
                if (post)
                  return (
                    <button key={post.id} onClick={() => onOpen(post)} aria-label={`Open ${shortDate(post.local_date)} photo`} className="block text-left">
                      <PhotoTile url={urls[post.photo_path]} label={shortDate(post.local_date)}>
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-black">
                          <Icon.Check size={12} />
                        </span>
                      </PhotoTile>
                    </button>
                  );
                if (isCurrent && i === list.length && canPostToday)
                  return (
                    <Link key={i} href={`/series/${series.id}/post`}>
                      <PhotoTile className="border-2 border-dashed border-accent">
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-accent">
                          <Icon.Camera />
                          Today
                        </span>
                      </PhotoTile>
                    </Link>
                  );
                return <PhotoTile key={i} className="opacity-60" label={past ? "Missed" : `${i + 1} of ${series.per_week}`} />;
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Change the kind of series and the Strava switch after starting. */
function StatsSettings({ series, userId, onSaved }: { series: Series; userId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  async function save(patch: Partial<Pick<Series, "activity" | "use_strava">>) {
    setError("");
    const next = { activity: series.activity, use_strava: series.use_strava, ...patch };
    if (!next.activity || next.activity === "read") next.use_strava = false;
    const { error: e } = await supabase.from("series").update(next).eq("id", series.id);
    if (e) setError("Couldn't save. Try again.");
    onSaved();
  }
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-left">
        <span className="flex-1">
          <span className="block text-[15px] font-semibold">Stats on photos</span>
          <span className="block text-xs text-muted">
            {series.activity
              ? `On${series.use_strava ? ", with your Strava" : ""}. Adding them is always optional.`
              : "Off. Turn on for running, walking, swimming, cycling or reading."}
          </span>
        </span>
        <Icon.Chevron />
      </button>
    );
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <ActivityPicker
        userId={userId}
        activity={series.activity}
        onActivity={(a) => save({ activity: a })}
        useStrava={series.use_strava}
        onUseStrava={(on) => save({ use_strava: on })}
      />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <button onClick={() => setOpen(false)} className="mt-3 text-sm font-semibold text-accent">
        Done
      </button>
    </div>
  );
}
