"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchProfiles } from "@/lib/social";
import { supabase } from "@/lib/supabase";
import { useSeries } from "@/lib/data";
import { buildCollage } from "@/lib/collage";
import { dateRange, shortDate } from "@/lib/dates";
import { usePhotoUrls } from "@/lib/photos";
import { scheduleLabel, seriesProgress } from "@/lib/progress";
import { PhotoTile } from "@/components/Photo";
import { RequireAuth } from "@/components/RequireAuth";
import { BackButton, Button, ButtonLink, Card, Icon, Spinner } from "@/components/ui";

export default function CompletePage() {
  return (
    <RequireAuth>
      <Complete />
    </RequireAuth>
  );
}

const BITS = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 53) % 100,
  delay: (i % 6) * 0.15,
  w: i % 3 === 0 ? 10 : 6,
  h: i % 2 === 0 ? 3 : 10,
  white: i % 4 === 0,
}));

function Complete() {
  const { id } = useParams<{ id: string }>();
  const { series, posts, loading } = useSeries(id);
  const urls = usePhotoUrls(posts.map((p) => p.photo_path));
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState("");
  const [cheers, setCheers] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.from("congrats").select("user_id").eq("series_id", id);
      const profiles = await fetchProfiles((data ?? []).map((c) => c.user_id));
      if (live) setCheers([...profiles.values()].map((p) => p.display_name));
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (loading) return <Spinner />;
  if (!series) return null;

  const p = seriesProgress(series, posts);
  const first = posts[0]?.local_date;
  const last = posts[posts.length - 1]?.local_date;

  async function share() {
    setSharing(true);
    setShareError("");
    try {
      const blob = await buildCollage(series!, posts);
      const file = new File([blob], `${series!.name.replace(/\W+/g, "-").toLowerCase()}-tickbox.jpg`, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: series!.name, text: `${series!.name}: ${posts.length} days done on Tickbox` });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setShareError("Couldn't make the collage. Try again.");
    }
    setSharing(false);
  }

  return (
    <main className="relative flex flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-48" aria-hidden>
        {BITS.map((b, i) => (
          <span
            key={i}
            className={`confetti-bit absolute rounded-sm ${b.white ? "bg-white" : "bg-accent"}`}
            style={{ left: `${b.left}%`, top: 10, width: b.w, height: b.h, animationDelay: `${b.delay}s` }}
          />
        ))}
      </div>
      <div className="safe-top px-5">
        <BackButton href={`/series/${series.id}`} />
      </div>
      <div className="flex flex-col items-center px-5 text-center">
        <div className="animate-pop flex h-24 w-24 items-center justify-center rounded-full bg-accent text-black ring-8 ring-accent/20">
          <Icon.Check size={44} />
        </div>
        <h1 className="mt-5 text-4xl font-bold tracking-tight">Series complete</h1>
        <p className="mt-1 text-sm text-muted">
          {series.name} · {p.weekly ? `${posts.length} photos · ${scheduleLabel(series)}` : `${posts.length} of ${series.total_days} days`}
          {first && last ? ` · ${dateRange(first, last)}` : ""}
        </p>
      </div>

      <div className="mt-6 grid grid-cols-4 gap-2 px-5">
        {posts.map((post) => (
          <PhotoTile key={post.id} url={urls[post.photo_path]} label={p.weekly ? shortDate(post.local_date) : `Day ${post.day_number}`} />
        ))}
        <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-2xl bg-accent text-black">
          <span className="text-2xl font-black italic">
            {posts.length}/{series.total_days}
          </span>
          <span className="text-[10px] font-semibold">{p.weekly ? "photos" : "days done"}</span>
        </div>
      </div>

      <div className="mt-5 space-y-3 px-5">
        {series.reason && (
          <Card className="px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-muted">You started because</div>
            <div className="mt-1 text-[15px]">{series.reason}</div>
          </Card>
        )}
        {cheers.length > 0 && (
          <Card className="flex items-center gap-3 px-4 py-3">
            <span className="text-accent">
              <Icon.Sparkle />
            </span>
            <span className="text-sm">
              <b>{cheers.slice(0, 3).join(", ")}</b>
              {cheers.length > 3 ? ` and ${cheers.length - 3} more` : ""} congratulated you
            </span>
          </Card>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Stat value={posts.length} label="photos" />
          <Stat value={p.bestStreak} label={p.weekly ? "week streak" : "day streak"} />
          <Stat value={p.missed} label={p.weekly ? "grace weeks used" : "grace days used"} />
        </div>
      </div>

      <div className="safe-bottom mt-auto space-y-3 px-5 pt-6">
        {shareError && <p className="text-center text-sm text-danger">{shareError}</p>}
        <Button onClick={share} disabled={sharing}>
          <Icon.Share /> {sharing ? "Making collage…" : "Share your collage"}
        </Button>
        <ButtonLink href="/past" variant="outline" className="mb-2">
          View past series
        </ButtonLink>
      </div>
    </main>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <Card className="py-3 text-center">
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </Card>
  );
}
