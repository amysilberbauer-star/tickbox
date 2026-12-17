"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FeedItem } from "@/lib/social";
import { usePhotoUrls } from "@/lib/photos";
import { headingLabel, seriesProgress } from "@/lib/progress";
import { useMyRuns } from "@/lib/strava";
import type { Post } from "@/lib/types";
import { PhotoSheet } from "./PhotoSheet";
import { PhotoTile } from "./Photo";
import { totalUpTo } from "./RunStats";
import { Avatar, Icon, cx } from "./ui";

type Entry = { post: Post; item: FeedItem };

/**
 * One feed post for a whole group challenge. Each day is a pile of everyone's
 * photos for that day; tap a pile to flick through them.
 */
export function GroupFeedCard({ items, me }: { items: FeedItem[]; me: string }) {
  const mine = items.find((i) => i.owner.id === me);
  const lead = mine ?? items[0];
  const { series } = lead;
  const weekly = series.frequency === "weekly";
  const allPosts = useMemo(() => items.flatMap((i) => i.posts), [items]);
  const urls = usePhotoUrls(allPosts.map((p) => p.photo_path));
  const myRuns = useMyRuns(
    (mine?.posts ?? []).map((p) => p.id),
    !!mine && !!series.activity,
  );
  const scroller = useRef<HTMLDivElement>(null);

  // Everyone's photos, grouped by day, newest first within a day.
  const days = useMemo(() => {
    const byDay = new Map<number, Entry[]>();
    for (const item of items)
      for (const post of item.posts) byDay.set(post.day_number, [...(byDay.get(post.day_number) ?? []), { post, item }]);
    for (const list of byDay.values()) list.sort((a, b) => b.post.created_at.localeCompare(a.post.created_at));
    return [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  }, [items]);

  const lastDay = days.length ? days[days.length - 1][0] : 0;
  const shown = Math.max(lastDay, 1);
  const nextCount = Math.min(series.total_days - shown, Math.max(1, 3 - days.length));
  const upcoming = Array.from({ length: Math.max(0, nextCount) }, (_, i) => shown + 1 + i);
  const dayLabel = (d: number) => (weekly ? `#${d}` : `Day ${d}`);

  const myProgress = mine ? seriesProgress(mine.series, mine.posts) : null;
  const canPost = !!mine && mine.series.status === "active" && !!myProgress?.canPost;
  // Weekly groups go by week; daily ones by the furthest day anyone has reached.
  const title = weekly
    ? headingLabel(lead.series, seriesProgress(lead.series, lead.posts))
    : `${series.name.replace(/\s+series$/i, "")} · Day ${shown}`;

  // People in the order they last posted.
  const people = useMemo(
    () =>
      [...items].sort((a, b) => {
        const la = a.posts[a.posts.length - 1]?.created_at ?? "";
        const lb = b.posts[b.posts.length - 1]?.created_at ?? "";
        return lb.localeCompare(la);
      }),
    [items],
  );
  const names = people.map((i) => (i.owner.id === me ? "You" : i.owner.display_name.split(/\s+/)[0]));
  const namesLine = names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} +${names.length - 2}`;

  const latestPile = days.length ? days[days.length - 1][1] : [];
  const postedLatest = new Set(latestPile.map((e) => e.item.owner.id));
  const newest = allPosts.length ? [...days.flatMap(([, l]) => l)].sort((a, b) => b.post.created_at.localeCompare(a.post.created_at))[0] : null;

  const [open, setOpen] = useState<{ day: number; index: number } | null>(null);
  const openPile = open ? (days.find(([d]) => d === open.day)?.[1] ?? []) : [];
  const current = open ? openPile[open.index] : null;

  useEffect(() => {
    const el = scroller.current;
    const target = el?.querySelector<HTMLElement>("[data-latest]");
    if (el && target) el.scrollLeft = target.offsetLeft - (el.clientWidth - target.clientWidth) / 2;
  }, [days.length, urls]);

  return (
    <article className="border-b border-line py-5">
      <div className="flex items-center gap-2 px-5">
        <div className="flex">
          {people.slice(0, 3).map((i, n) => (
            <span key={i.owner.id} className={cx("rounded-full ring-2 ring-black", n > 0 && "-ml-2")}>
              <Avatar name={i.owner.display_name} size={28} />
            </span>
          ))}
        </div>
        <span className="truncate text-sm font-medium">{namesLine}</span>
      </div>
      <Link href={`/challenge/${series.challenge_id}`} className="mt-2 block px-5 text-2xl font-bold tracking-tight">
        {title}
      </Link>
      <Link href={`/challenge/${series.challenge_id}`} className="mx-5 mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-accent">
        💪 Group challenge <Icon.Chevron />
      </Link>

      <div ref={scroller} className="no-scrollbar mt-2 flex snap-x snap-mandatory items-center gap-3 overflow-x-auto px-5 py-4">
        {days.length === 0 &&
          (canPost ? (
            <Link href={`/series/${mine!.series.id}/post`} className="w-[42%] shrink-0 snap-center">
              <PhotoTile className="border-2 border-dashed border-accent">
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-semibold text-accent">
                  <Icon.Camera /> Post {dayLabel(1)}
                </span>
              </PhotoTile>
            </Link>
          ) : (
            <div className="w-[42%] shrink-0 snap-center">
              <PhotoTile className="border-2 border-dashed border-line">
                <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-muted">{dayLabel(1)}</span>
              </PhotoTile>
            </div>
          ))}
        {days.map(([day, pile]) => {
          const isLatest = day === lastDay;
          return (
            <button
              key={day}
              onClick={() => setOpen({ day, index: 0 })}
              aria-label={`${dayLabel(day)}: ${pile.length} ${pile.length === 1 ? "photo" : "photos"}`}
              data-latest={isLatest || undefined}
              className={cx("relative block shrink-0 snap-center text-left", isLatest ? "w-[42%]" : "w-[28%]")}
            >
              {pile.slice(1, 3).map((e, n) => (
                <span
                  key={e.post.id}
                  aria-hidden
                  className="absolute inset-0 overflow-hidden rounded-2xl border border-line bg-card-2 shadow-lg"
                  style={{ transform: `translate(${(n + 1) * 5}px, ${-(n + 1) * 5}px) rotate(${(n + 1) * 2.5}deg)`, zIndex: 2 - n }}
                >
                  {urls[e.post.photo_path] && <img src={urls[e.post.photo_path]} alt="" className="h-full w-full object-cover" />}
                </span>
              ))}
              <span className="relative z-10 block shadow-lg">
                <PhotoTile url={urls[pile[0].post.photo_path]} label={dayLabel(day)} className={isLatest ? "border-2 border-accent" : ""}>
                  {pile.length > 1 && (
                    <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/70 py-0.5 pl-0.5 pr-2 text-xs font-bold">
                      <span className="flex">
                        {pile.slice(0, 3).map((e, n) => (
                          <span key={e.post.id} className={cx("rounded-full ring-1 ring-black", n > 0 && "-ml-1.5")}>
                            <Avatar name={e.item.owner.display_name} size={isLatest ? 20 : 16} />
                          </span>
                        ))}
                      </span>
                      {pile.length}
                    </span>
                  )}
                </PhotoTile>
              </span>
            </button>
          );
        })}
        {upcoming.map((d) => (
          <div
            key={`next-${d}`}
            className="flex aspect-[3/4] w-[28%] shrink-0 snap-center items-center justify-center rounded-2xl border border-dashed border-line text-xs font-semibold uppercase tracking-widest text-muted"
          >
            {dayLabel(d)}
          </div>
        ))}
      </div>

      {days.length > 0 && (
        <div className="flex items-center gap-3 px-5">
          <div className="flex gap-1" aria-hidden>
            {people.map((i) => (
              <span key={i.owner.id} className={cx("h-1.5 w-1.5 rounded-full", postedLatest.has(i.owner.id) ? "bg-accent" : "bg-line")} />
            ))}
          </div>
          <button onClick={() => setOpen({ day: lastDay, index: 0 })} className="flex items-center text-sm font-medium text-accent">
            {postedLatest.size} of {items.length} posted {dayLabel(lastDay)} <Icon.Chevron />
          </button>
        </div>
      )}
      {newest?.post.caption && (
        <p className="mt-2 px-5 text-[15px]">
          <b>{newest.item.owner.id === me ? "You" : newest.item.owner.display_name.split(/\s+/)[0]}</b> {newest.post.caption}
        </p>
      )}
      {days.length > 0 && canPost && (
        <Link
          href={`/series/${mine!.series.id}/post`}
          className="mx-5 mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-black"
        >
          <Icon.Camera size={16} /> Post your {weekly ? "photo" : dayLabel(mine!.posts.length + 1)}
        </Link>
      )}
      {days.length > 0 && <p className="mt-2 px-5 text-xs text-muted">Tap a pile to flick through everyone’s photos</p>}

      {open && current && (
        <PhotoSheet
          key={current.post.id}
          post={current.post}
          series={current.item.series}
          owner={current.item.owner}
          me={me}
          url={urls[current.post.photo_path]}
          onClose={() => setOpen(null)}
          run={current.item.owner.id === me ? myRuns[current.post.id] : undefined}
          totalMetres={totalUpTo(current.item.posts, current.post, current.item.owner.id === me ? myRuns : {}, current.item.series.activity)}
          pager={{
            index: open.index,
            total: openPile.length,
            onPrev: () => setOpen((o) => (o ? { ...o, index: Math.max(0, o.index - 1) } : o)),
            onNext: () => setOpen((o) => (o ? { ...o, index: Math.min(openPile.length - 1, o.index + 1) } : o)),
          }}
        />
      )}
    </article>
  );
}
