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
  seriesId,
  seriesName,
  tag,
  cta,
  userId,
  photo,
  onRetake,
}: {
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

  async function post() {
    setBusy(true);
    setError("");
    const path = `${userId}/${seriesId}/${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from("photos").upload(path, photo.blob, { contentType: "image/jpeg" });
    if (up.error) {
      setBusy(false);
      setError("Couldn't upload the photo. Check your connection and try again.");
      return;
    }
    const { error } = await supabase.from("posts").insert({ series_id: seriesId, photo_path: path, caption: caption.trim() });
    if (error) {
      await supabase.storage.from("photos").remove([path]);
      setBusy(false);
      setError(error.message);
      return;
    }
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
        <ErrorText>{error}</ErrorText>
        <Button onClick={post} disabled={busy} className="mt-auto mb-2">
          {busy ? "Posting…" : cta}
        </Button>
      </div>
    </main>
  );
}
