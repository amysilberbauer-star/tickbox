"use client";

/* eslint-disable @next/next/no-img-element */
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useSeries } from "@/lib/data";
import { stampText, startsLabel } from "@/lib/dates";
import { seriesProgress } from "@/lib/progress";
import { photoTakenDate } from "@/lib/exif";
import { captureStampedPhoto, stampPickedPhoto } from "@/lib/stamp";
import { supabase } from "@/lib/supabase";
import { attachRun, isSport, todaysRuns, type TodayRun } from "@/lib/strava";
import { formatDistance, formatDuration } from "@/lib/runFormat";
import type { Series } from "@/lib/types";
import { RouteIcon, StravaCredit } from "@/components/RunStats";
import { StatsInput, emptyStats, readStats } from "@/components/StatsInput";
import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
import { Button, ButtonLink, ErrorText, Header, Icon, Spinner } from "@/components/ui";

export default function PostPage() {
  return (
    <RequireAuth>
      <PostFlow />
    </RequireAuth>
  );
}

function PostFlow() {
  const { id } = useParams<{ id: string }>();
  const { session } = useAuth();
  const { series, posts, loading } = useSeries(id);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  if (loading) return <Spinner />;
  if (!series || series.user_id !== session?.user.id)
    return (
      <main>
        <Header title="Series not found" back="/" />
      </main>
    );

  const p = seriesProgress(series, posts);
  if (!p.canPost) {
    return (
      <main className="flex flex-1 flex-col">
        <Header title={series.name} back={`/series/${series.id}`} />
        <div className="space-y-4 px-5">
          <p className="text-muted">
            {p.upcoming
              ? `${startsLabel(series.start_date, p.today)}. Come back then for your Day 1 photo.`
              : p.weekDone && series.status === "active"
              ? `You've done ${series.per_week} this week. Your next photo can go in next week.`
              : p.postedToday
              ? "You've already posted today's photo. Come back tomorrow for the next one."
              : series.status === "completed"
                ? "This series is finished."
                : "This series has ended."}
          </p>
          <ButtonLink href={`/series/${series.id}`} variant="outline">
            Back to series
          </ButtonLink>
        </div>
      </main>
    );
  }

  const day = p.done + 1;
  const tag = p.weekly
    ? `Week ${p.week} · ${p.doneThisWeek + 1} of ${series.per_week}`
    : `Day ${day} of ${series.total_days}`;
  return photo ? (
    <Compose
      series={series}
      seriesId={series.id}
      seriesName={series.name}
      tag={tag}
      cta={p.weekly ? "Post photo" : `Post Day ${day}`}
      userId={session.user.id}
      photo={photo}
      onRetake={() => setPhoto(null)}
    />
  ) : (
    <Camera
      title={series.name}
      subtitle={tag}
      closeHref={`/series/${series.id}`}
      today={p.today}
      onCapture={(blob) => setPhoto({ blob, url: URL.createObjectURL(blob) })}
    />
  );
}

function Camera({
  title,
  subtitle,
  closeHref,
  today,
  onCapture,
}: {
  title: string;
  subtitle: string;
  closeHref: string;
  today: string;
  onCapture: (b: Blob) => void;
}) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => stampText());
  const picker = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState("");

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPicking(true);
    setPickError("");
    try {
      // Only photos taken today count, checked against the date saved in the photo.
      const taken = await photoTakenDate(file);
      if (!taken) {
        setPickError("We can't tell when that photo was taken, so it can't be used. Pick a photo you took today, or take one now.");
      } else if (taken !== today) {
        setPickError("That photo wasn't taken today. Pick one from today, or take one now.");
      } else {
        onCapture(await stampPickedPhoto(file, false));
      }
    } catch {
      setPickError("Couldn't open that photo. Try a different one.");
    }
    setPicking(false);
  }

  useEffect(() => {
    const t = setInterval(() => setNow(stampText()), 10_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setError("This browser can't open the camera. Try Safari on iPhone or Chrome on Android."));
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => {});
        }
      })
      .catch(() => setError("Tickbox needs your camera to take today's photo. Allow camera access in your browser settings and try again."));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const shoot = useCallback(async () => {
    if (!video.current || !ready) return;
    try {
      onCapture(await captureStampedPhoto(video.current, facing === "user"));
    } catch {
      setError("Couldn't take the photo. Try again.");
    }
  }, [ready, facing, onCapture]);

  return (
    <main className="fixed inset-0 z-40 mx-auto flex max-w-md flex-col bg-black">
      <header className="safe-top flex items-center justify-between px-5 pb-3">
        <button aria-label="Close camera" onClick={() => router.push(closeHref)} className="flex h-10 w-10 items-center justify-center rounded-full bg-card-2">
          <Icon.Close />
        </button>
        <div className="text-center">
          <div className="text-[15px] font-semibold">{title}</div>
          <div className="text-xs text-muted">{subtitle}</div>
        </div>
        <span className="w-10" />
      </header>

      <div className="relative mx-4 aspect-[3/4] overflow-hidden rounded-3xl bg-card-2">
        <video
          ref={video}
          playsInline
          muted
          onLoadedData={() => setReady(true)}
          className="absolute inset-0 h-full w-full object-cover"
          style={facing === "user" ? { transform: "scaleX(-1)" } : undefined}
        />
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="border-[0.5px] border-white/15" />
          ))}
        </div>
        {!ready && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Opening camera…</div>}
        {error && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted">{error}</div>}
        <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold">
          <span className="h-2 w-2 rounded-full bg-accent" />
          {now}
        </div>
      </div>
      <p className="mt-3 px-8 text-center text-xs text-muted">
        Take a photo, or pick one you took today from your camera roll. It&apos;s stamped with today&apos;s date.
      </p>
      {pickError && <p className="mt-2 px-8 text-center text-sm text-danger">{pickError}</p>}
      <input ref={picker} type="file" accept="image/*" className="hidden" onChange={picked} aria-label="Choose from camera roll" />

      <div className="safe-bottom mt-auto flex items-center justify-center gap-10 pb-6">
        <button
          aria-label="Choose from camera roll"
          onClick={() => picker.current?.click()}
          disabled={picking}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card-2 disabled:opacity-40"
        >
          <Icon.Gallery />
        </button>
        <button
          aria-label="Take photo"
          onClick={shoot}
          disabled={!ready}
          className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white disabled:opacity-40"
        >
          <span className="h-[62px] w-[62px] rounded-full bg-accent transition active:scale-90" />
        </button>
        <button
          aria-label="Switch camera"
          onClick={() => {
            setReady(false);
            setError("");
            setFacing((f) => (f === "user" ? "environment" : "user"));
          }}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card-2"
        >
          <Icon.Flip />
        </button>
      </div>
    </main>
  );
}

function Compose({
  series,
  seriesId,
  seriesName,
  tag,
  cta,
  userId,
  photo,
  onRetake,
}: {
  series: Series;
  seriesId: string;
  seriesName: string;
  tag: string;
  cta: string;
  userId: string;
  photo: { blob: Blob; url: string };
  onRetake: () => void;
}) {
  const router = useRouter();
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activity = series.activity;
  const [showStats, setShowStats] = useState(false);
  const [stats, setStats] = useState(emptyStats);
  const strava = useTodaysRun(series);

  async function post() {
    const typed = activity && showStats ? readStats(stats, activity) : { stat_value: null, stat_seconds: null };
    if (typeof typed === "string") {
      setError(typed);
      return;
    }
    setBusy(true);
    setError("");
    const path = `${userId}/${seriesId}/${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from("photos").upload(path, photo.blob, { contentType: "image/jpeg" });
    if (up.error) {
      setBusy(false);
      setError("Couldn't upload the photo. Check your connection and try again.");
      return;
    }
    const { data: made, error } = await supabase
      .from("posts")
      .insert({ series_id: seriesId, photo_path: path, caption: caption.trim(), ...typed })
      .select("id")
      .single();
    if (error) {
      await supabase.storage.from("photos").remove([path]);
      setBusy(false);
      setError(error.message);
      return;
    }
    if (strava.chosen && made) await attachRun(made.id, strava.chosen.id).catch(() => false);
    const { data: s } = await supabase.from("series").select("status").eq("id", seriesId).single();
    router.replace(s?.status === "completed" ? `/series/${seriesId}/complete` : `/series/${seriesId}`);
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title="New post" back={undefined} center right={undefined} />
      <div className="safe-bottom flex flex-1 flex-col gap-5 px-5">
        <div className="relative aspect-[3/4] overflow-hidden rounded-3xl border border-line">
          <img src={photo.url} alt={`Your photo for ${tag}`} className="absolute inset-0 h-full w-full object-cover" />
          <span className="absolute left-3 top-3 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-black">
            {seriesName.replace(/\s+series$/i, "")} · {tag}
          </span>
          <button onClick={onRetake} disabled={busy} className="absolute right-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold">
            Retake
          </button>
        </div>
        <label className="block">
          <div className="mb-2 text-[13px] font-medium text-muted">Caption</div>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value.slice(0, 150))}
            placeholder="How did it go today?"
            rows={3}
            className="w-full resize-none rounded-2xl border border-line bg-card px-4 py-3 text-[15px] outline-none placeholder:text-muted focus:border-accent"
          />
          <div className="text-right text-xs text-muted">{caption.length} / 150</div>
        </label>
        {series.use_strava && isSport(activity) && <StravaRun strava={strava} activity={activity} />}
        {activity &&
          (showStats ? (
            <div>
              <div className="mb-2 flex items-center text-[13px] font-medium text-muted">
                <span className="flex-1">{activity === "read" ? "Pages read" : "Distance and time"} · optional, friends see this</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowStats(false);
                    setStats(emptyStats);
                  }}
                  className="text-muted underline"
                >
                  Remove
                </button>
              </div>
              <StatsInput activity={activity} value={stats} onChange={setStats} />
            </div>
          ) : (
            <button type="button" onClick={() => setShowStats(true)} className="flex items-center gap-1.5 self-start text-sm font-semibold text-accent">
              <Icon.Plus /> {activity === "read" ? "Add pages read" : "Add distance and time"} <span className="font-normal text-muted">(optional)</span>
            </button>
          ))}
        <ErrorText>{error}</ErrorText>
        <Button onClick={post} disabled={busy} className="mt-auto mb-2">
          {busy ? "Posting…" : cta}
        </Button>
      </div>
    </main>
  );
}

type StravaState = { loading: boolean; connected: boolean; runs: TodayRun[]; chosen: TodayRun | null; error: string; pick: (r: TodayRun | null) => void };

/** Today's Strava activity for this series, picked automatically. Only you see it. */
function useTodaysRun(series: Series): StravaState {
  const on = series.use_strava && isSport(series.activity);
  const [state, setState] = useState({ loading: on, connected: true, runs: [] as TodayRun[], error: "" });
  const [chosen, setChosen] = useState<TodayRun | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    todaysRuns(series.id).then((r) => {
      if (!live) return;
      setState({ loading: false, connected: r.connected, runs: r.runs ?? [], error: r.error ?? "" });
      // The longest one, if there are a few.
      const best = [...(r.runs ?? [])].sort((a, b) => b.distance_m - a.distance_m)[0];
      setChosen(best ?? null);
    });
    return () => {
      live = false;
    };
  }, [on, series.id]);
  return { ...state, chosen, pick: setChosen };
}

function StravaRun({ strava, activity }: { strava: StravaState; activity: string }) {
  const noun = activity === "ride" ? "ride" : activity === "swim" ? "swim" : activity === "walk" ? "walk" : "run";
  if (strava.loading) return <p className="text-sm text-muted">Looking for today&apos;s {noun} on Strava…</p>;
  if (!strava.connected)
    return (
      <p className="text-sm text-muted">
        Strava isn&apos;t connected.{" "}
        <Link href="/settings" className="font-semibold text-accent">
          Connect it in Settings
        </Link>
      </p>
    );
  if (!strava.runs.length)
    return (
      <p className="text-sm text-muted">
        {strava.error || `No ${noun} on Strava yet today. If you post now, it's added when it syncs.`}
      </p>
    );
  return (
    <div className="space-y-2">
      {strava.runs.map((r) => {
        const on = strava.chosen?.id === r.id;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => strava.pick(on ? null : r)}
            className={`flex w-full items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 text-left ${on ? "border-accent" : "border-line"}`}
          >
            <span className="rounded-lg bg-card-2 p-1">
              <RouteIcon polyline={r.polyline} size={32} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{r.name || "Strava activity"}</span>
              <span className="block text-xs text-muted">
                {activity === "swim" ? `${Math.round(r.distance_m).toLocaleString("en-GB")} m` : `${formatDistance(r.distance_m)} km`} ·{" "}
                {formatDuration(r.moving_s)} · {on ? "added" : "tap to add"}
              </span>
            </span>
            {on && (
              <span className="text-accent">
                <Icon.Check />
              </span>
            )}
          </button>
        );
      })}
      <StravaCredit />
    </div>
  );
}
