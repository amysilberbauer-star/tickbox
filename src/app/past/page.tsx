"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { buildCollage, buildStoryCollage } from "@/lib/collage";
import { CollagePreview } from "@/components/CollagePreview";
import { useAuth } from "@/lib/auth";
import { fetchMySeries } from "@/lib/data";
import { dateRange, shortDate } from "@/lib/dates";
import { usePhotoUrls } from "@/lib/photos";
import type { Post, Series } from "@/lib/types";
import { scheduleLabel } from "@/lib/progress";
import { PhotoTile } from "@/components/Photo";
import { RequireAuth } from "@/components/RequireAuth";
import { Header, Icon, Spinner, cx } from "@/components/ui";

type Item = { series: Series; posts: Post[] };

export default function PastPage() {
  return (
    <RequireAuth>
      <Past />
    </RequireAuth>
  );
}

function Past() {
  const { session } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [tab, setTab] = useState<"completed" | "ended_early">("completed");

  useEffect(() => {
    if (!session) return;
    fetchMySeries(session.user.id, ["completed", "ended_early"]).then(setItems);
  }, [session]);

  const shown = (items ?? []).filter((i) => i.series.status === tab);
  const finished = (items ?? []).filter((i) => i.series.status === "completed");
  const photoDays = finished.reduce((n, i) => n + i.posts.length, 0);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Past series" back="/" />
      <div className="flex-1 space-y-4 px-5 pb-10">
        <p className="text-sm text-muted">
          {finished.length} series finished · {photoDays}{" "}
          {photoDays === 1 ? "photo" : "photos"}
        </p>
        <div className="grid grid-cols-2 rounded-full bg-card p-1">
          {(["completed", "ended_early"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cx(
                "h-9 rounded-full text-sm font-semibold",
                tab === t ? "bg-accent text-black" : "text-muted",
              )}
            >
              {t === "completed" ? "Completed" : "Ended early"}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">Only you can see your past series.</p>
        {items === null ? (
          <Spinner />
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">
            {tab === "completed"
              ? "Finished series will show up here."
              : "Nothing here. Keep it that way!"}
          </p>
        ) : (
          shown.map((i) => <PastCard key={i.series.id} item={i} />)
        )}
      </div>
    </main>
  );
}

function PastCard({ item }: { item: Item }) {
  const { series, posts } = item;
  const preview = posts.slice(0, 4);
  const urls = usePhotoUrls(preview.map((p) => p.photo_path));
  const first = posts[0]?.local_date ?? series.start_date;
  const last = posts[posts.length - 1]?.local_date;
  const extra = posts.length - preview.length;
  const [showCollage, setShowCollage] = useState(false);
  const makeCollage = useCallback(() => buildCollage(series, posts), [series, posts]);
  const makeStory = useCallback(() => buildStoryCollage(series, posts), [series, posts]);

  return (
    <div className="rounded-2xl border border-line bg-card">
      <Link
        href={
          series.status === "completed"
            ? `/series/${series.id}/complete`
            : `/series/${series.id}`
        }
        className="block p-4 pb-3"
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="text-lg font-bold">{series.name}</div>
            <div className="text-xs text-muted">
              {last ? dateRange(first, last) : shortDate(first)} ·{" "}
              {scheduleLabel(series)}
            </div>
          </div>
          <span
            className={cx(
              "rounded-full px-2.5 py-1 text-xs font-semibold",
              series.status === "completed"
                ? "bg-accent text-black"
                : "bg-card-2 text-muted",
            )}
          >
            {series.status === "completed" ? "✓ " : ""}
            {posts.length}/{series.total_days}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {preview.map((p) => (
            <PhotoTile
              key={p.id}
              url={urls[p.photo_path]}
              label={
                series.frequency === "weekly"
                  ? shortDate(p.local_date)
                  : `Day ${p.day_number}`
              }
              className="rounded-lg"
            />
          ))}
          {extra > 0 && (
            <div className="flex aspect-[3/4] items-center justify-center rounded-lg bg-card-2 text-sm font-semibold">
              +{extra}
            </div>
          )}
        </div>
      </Link>
      {series.status === "completed" && posts.length > 0 && (
        <div className="px-4 pb-4">
          <button
            onClick={() => setShowCollage(true)}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-accent text-sm font-semibold text-accent disabled:opacity-50"
          >
            <Icon.Share /> Share collage
          </button>
        </div>
      )}
      {showCollage && (
        <CollagePreview
          build={makeCollage}
          buildStory={makeStory}
          name={series.name}
          text={`${series.name}: ${posts.length} days done on Tickbox`}
          onClose={() => setShowCollage(false)}
        />
      )}
    </div>
  );
}
