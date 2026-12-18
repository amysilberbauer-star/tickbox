"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { congratulate, fetchFeed, giveHighFive, takeBackHighFive, uncongratulate, unreadCount, type FeedItem } from "@/lib/social";
import { usePhotoUrls } from "@/lib/photos";
import { headingLabel, progressLabel, seriesProgress } from "@/lib/progress";
import { shortDate, startsLabel } from "@/lib/dates";
import { PhotoTile } from "./Photo";
import { StatsOverlay, totalUpTo } from "./RunStats";
import { useMyRuns } from "@/lib/strava";
import { PhotoSheet } from "./PhotoSheet";
import { GroupFeedCard } from "./GroupFeedCard";
import { ConfettiBurst } from "./ConfettiBurst";
import type { Post } from "@/lib/types";
import { Avatar, ButtonLink, Icon, Spinner, cx } from "./ui";

type Item = FeedItem;

export function Feed() {
  const { session, profile } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [note, setNote] = useState("");
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!session || !profile) return;
    let live = true;
    fetchFeed(profile).then((list) => {
      if (live) setItems(list);
    });
    unreadCount().then((n) => live && setUnread(n));
    return () => {
      live = false;
    };
  }, [session, profile]);

  const mine = useMemo(() => (items ?? []).filter((i) => i.owner.id === session?.user.id), [items, session]);
  const postable = useMemo(
    () => mine.filter((i) => i.series.status === "active" && seriesProgress(i.series, i.posts).canPost),
    [mine],
  );
  const activeCount = mine.filter((i) => i.series.status === "active").length;
  // A group challenge is one post, placed where its most recent member is.
  const cards = useMemo(() => {
    const out: (Item | Item[])[] = [];
    const groups = new Map<string, Item[]>();
    for (const item of items ?? []) {
      const cid = item.series.challenge_id;
      if (!cid) out.push(item);
      else if (groups.has(cid)) groups.get(cid)!.push(item);
      else {
        const list = [item];
        groups.set(cid, list);
        out.push(list);
      }
    }
    return out;
  }, [items]);

  function onCamera() {
    setNote("");
    if (postable.length === 1) router.push(`/series/${postable[0].series.id}/post`);
    else if (postable.length > 1) setPicker(true);
    else if (activeCount > 0) setNote("Nothing to post right now. Your series are done for today or haven't started yet.");
    else router.push("/new");
  }

  return (
    <main className="flex flex-1 flex-col">
      <header className="safe-top flex items-center gap-2 px-5 pb-2">
        <div className="flex flex-1 items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-black">
            <Icon.Check size={16} />
          </span>
          <span className="text-xl font-bold tracking-tight">tickbox</span>
        </div>
        <Link href="/new" className="flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-black">
          <Icon.Plus /> New series
        </Link>
        <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-card-2">
          <Icon.Bell />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-black">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Link>
        <Link href="/settings" aria-label="Settings" className="flex h-10 w-10 items-center justify-center rounded-full bg-card-2">
          <Icon.User />
        </Link>
      </header>

      <div className="flex-1 pb-32">
        {items === null ? (
          <Spinner />
        ) : mine.length === 0 && items.length === 0 ? (
          <EmptyFeed />
        ) : (
          cards.map((card) =>
            Array.isArray(card) ? (
              <GroupFeedCard key={card[0].series.challenge_id} items={card} me={session!.user.id} />
            ) : (
              <FeedCard key={card.series.id} item={card} me={session!.user.id} />
            ),
          )
        )}
      </div>

      {note && (
        <div className="fixed inset-x-0 bottom-[calc(7rem+var(--bar-lift,0px))] z-20 mx-auto w-fit max-w-[90%] rounded-full bg-card-2 px-4 py-2 text-center text-sm">
          {note}
        </div>
      )}

      <nav className="safe-bottom bottom-bar fixed inset-x-0 z-10 mx-auto w-full max-w-md border-t border-line bg-black/90 backdrop-blur">
        <div className="grid grid-cols-5 items-center pt-2">
          <TabLink href="/friends" label="Friends" icon={<Icon.AddUser />} />
          <TabLink href="/groups" label="Groups" icon={<Icon.Group />} />
          <div className="flex justify-center">
            <button
              onClick={onCamera}
              aria-label="Post today's photo"
              className="-mt-8 flex h-[68px] w-[68px] items-center justify-center rounded-full border-4 border-black bg-accent text-black shadow-[0_0_0_2px_var(--color-accent)]"
            >
              <Icon.Camera size={28} />
            </button>
          </div>
          <TabLink href="/past" label="Past series" icon={<Icon.Trophy />} />
          <TabLink href="/stats" label="Stats" icon={<Icon.Chart />} />
        </div>
      </nav>

      {picker && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/70" onClick={() => setPicker(false)}>
          <div className="safe-bottom mx-auto w-full max-w-md rounded-t-3xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 text-lg font-bold">Post to which series?</h2>
            <div className="space-y-2">
              {postable.map((i) => (
                <Link
                  key={i.series.id}
                  href={`/series/${i.series.id}/post`}
                  className="flex items-center justify-between rounded-2xl border border-line bg-card-2 px-4 py-3"
                >
                  <span className="font-semibold">{i.series.name}</span>
                  <span className="text-sm text-muted">
                    Day {i.posts.length + 1} of {i.series.total_days}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function TabLink({ href, label, icon }: { href: string; label: string; icon: React.ReactNode }) {
  return (
    <Link href={href} className="flex flex-col items-center gap-1 text-[11px] text-white/80">
      <span className="flex h-6 items-center">{icon}</span>
      <span className="whitespace-nowrap">{label}</span>
    </Link>
  );
}

function EmptyFeed() {
  return (
    <div className="mx-5 mt-10 rounded-3xl border border-dashed border-line p-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-card-2 text-accent">
        <Icon.Camera size={26} />
      </div>
      <h2 className="mt-4 text-lg font-bold">Start your first series</h2>
      <p className="mt-1 text-sm text-muted">Choose a goal and how many days. Then post one photo a day.</p>
      <ButtonLink href="/new" className="mt-6">
        Start a series
      </ButtonLink>
    </div>
  );
}

export function FeedCard({ item, me }: { item: Item; me: string }) {
  const { series, posts, owner } = item;
  const isMine = owner.id === me;
  const [cheers, setCheers] = useState(item.congrats.map((c) => c.user_id));
  const cheered = cheers.includes(me);
  // Bumped on each congratulate, so the burst replays.
  const [burst, setBurst] = useState(0);
  async function toggleCheer() {
    if (cheered) {
      setCheers((c) => c.filter((id) => id !== me));
      await uncongratulate(me, series.id);
    } else {
      setCheers((c) => [...c, me]);
      setBurst((n) => n + 1);
      setTimeout(() => setBurst(0), 2200);
      await congratulate(series.id).catch(() => setCheers((c) => c.filter((id) => id !== me)));
    }
  }
  const urls = usePhotoUrls(posts.map((p) => p.photo_path));
  // Your own Strava stats. Friends only ever see the stats typed in.
  const runs = useMyRuns(
    posts.map((p) => p.id),
    isMine && !!series.activity,
  );
  const scroller = useRef<HTMLDivElement>(null);
  const latest = posts[posts.length - 1];
  const [fives, setFives] = useState(item.highFives ?? []);
  const fived = fives.includes(me);
  const [pop, setPop] = useState(false);
  const [comments, setComments] = useState(item.commentCount ?? 0);
  const [open, setOpen] = useState<Post | null>(null);
  const onSheetChange = useCallback(
    (c: { highFives: string[]; comments: number }) => {
      if (open?.id !== latest?.id) return;
      setFives(c.highFives);
      setComments(c.comments);
    },
    [open, latest],
  );
  async function toggleFive() {
    if (!latest) return;
    if (fived) {
      setFives((f) => f.filter((id) => id !== me));
      await takeBackHighFive(me, latest.id);
    } else {
      setFives((f) => [...f, me]);
      setPop(true);
      setTimeout(() => setPop(false), 600);
      await giveHighFive(latest.id).catch(() => setFives((f) => f.filter((id) => id !== me)));
    }
  }
  const done = series.status === "completed";
  const progress = seriesProgress(series, posts);
  // Always show at least three tiles: the photos so far (or today's Day 1 slot),
  // then the next days still to come, never past the end of the series.
  const shownSoFar = Math.max(posts.length, 1);
  const nextCount = Math.min(series.total_days - shownSoFar, Math.max(1, 3 - shownSoFar));
  const upcomingDays = Array.from({ length: Math.max(0, nextCount) }, (_, i) => shownSoFar + 1 + i);

  useEffect(() => {
    // Start with the newest photo in view.
    const el = scroller.current;
    const target = el?.querySelector<HTMLElement>("[data-latest]");
    if (el && target) el.scrollLeft = target.offsetLeft - (el.clientWidth - target.clientWidth) / 2;
  }, [posts.length, urls]);

  return (
    <article
      className={cx(
        "relative isolate border-b border-line py-5",
        done && "overflow-hidden bg-[radial-gradient(120%_70%_at_50%_0%,rgba(125,216,127,0.28),transparent_70%)]",
      )}
    >
      {done && <SpotlightConfetti />}
      {burst > 0 && <ConfettiBurst key={burst} />}
      {done && (
        <div className="mx-5 mb-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-[13px] font-bold text-black">
          🏆 Finished · {posts.length} of {series.total_days}
        </div>
      )}
      <div className="flex items-center gap-2 px-5">
        <Link href={`/u/${owner.username}`} className="flex flex-1 items-center gap-2">
          <Avatar name={owner.display_name} size={28} />
          <span className="text-sm font-medium">{owner.display_name}</span>
        </Link>
        {done && !isMine && (
          <button
            onClick={toggleCheer}
            aria-pressed={cheered}
            className={cx(
              "flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition active:scale-95",
              cheered ? "border-accent bg-accent text-black" : "border-accent text-accent",
            )}
          >
            <Icon.Sparkle /> {cheered ? "Congratulated" : "Congratulate"}
          </button>
        )}
        {done && isMine && cheers.length > 0 && (
          <span className="flex items-center gap-1.5 text-sm font-medium text-accent">
            <Icon.Sparkle /> {cheers.length} {cheers.length === 1 ? "cheer" : "cheers"}
          </span>
        )}
      </div>
      <Link href={`/series/${series.id}`} className="mt-2 block px-5 text-2xl font-bold tracking-tight">
        {headingLabel(series, progress)}
      </Link>
      {series.challenge_id && (
        <Link href={`/challenge/${series.challenge_id}`} className="mx-5 mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-accent">
          💪 Group challenge <Icon.Chevron />
        </Link>
      )}

      <div ref={scroller} className="no-scrollbar mt-4 flex snap-x snap-mandatory items-center gap-3 overflow-x-auto px-5">
        {posts.length === 0 && progress.upcoming && (
          <div className="w-[40%] shrink-0 snap-center">
            <PhotoTile className="border-2 border-dashed border-line">
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center text-sm font-semibold text-muted">
                {startsLabel(series.start_date, progress.today)}
              </span>
            </PhotoTile>
          </div>
        )}
        {posts.length === 0 && !progress.upcoming && !isMine && (
          <div className="w-[40%] shrink-0 snap-center">
            <PhotoTile className="border-2 border-dashed border-line">
              <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-muted">Day 1</span>
            </PhotoTile>
          </div>
        )}
        {posts.length === 0 && !progress.upcoming && isMine && (
          <Link href={`/series/${series.id}/post`} className="w-[40%] shrink-0 snap-center">
            <PhotoTile className="border-2 border-dashed border-accent">
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-semibold text-accent">
                <Icon.Camera /> {progress.weekly ? "Post first photo" : "Post Day 1"}
              </span>
            </PhotoTile>
          </Link>
        )}
        {posts.map((p) => {
          const isLatest = p.id === latest?.id;
          return (
            <button
              key={p.id}
              onClick={() => setOpen(p)}
              aria-label={`Open ${progress.weekly ? shortDate(p.local_date) : `Day ${p.day_number}`} photo`}
              data-latest={isLatest || undefined}
              className={cx("block shrink-0 snap-center text-left", isLatest ? "w-[40%]" : "w-[26%]")}
            >
              <PhotoTile url={urls[p.photo_path]} label={progress.weekly ? shortDate(p.local_date) : `Day ${p.day_number}`} className={isLatest ? "border-2 border-accent" : ""}>
                {isLatest && (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-black">
                    <Icon.Check size={14} />
                  </span>
                )}
                {isLatest && (
                  <StatsOverlay post={p} run={runs[p.id]} activity={series.activity} totalMetres={totalUpTo(posts, p, runs, series.activity)} />
                )}
              </PhotoTile>
            </button>
          );
        })}
        {done ? (
          <div className="flex aspect-[3/4] w-[26%] shrink-0 rotate-3 snap-center flex-col items-center justify-center rounded-2xl bg-accent text-black">
            <span className="text-4xl font-black italic">
              {posts.length}/{series.total_days}
            </span>
            <span className="text-sm font-semibold">complete</span>
          </div>
        ) : (
          upcomingDays.map((d) => (
            <div
              key={`next-${d}`}
              className="flex aspect-[3/4] w-[26%] shrink-0 snap-center items-center justify-center rounded-2xl border border-dashed border-line text-xs font-semibold uppercase tracking-widest text-muted"
            >
              {progress.weekly ? `#${d}` : `Day ${d}`}
            </div>
          ))
        )}
      </div>

      <div className="mt-4 flex items-center gap-3 px-5">
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: Math.min(series.total_days, 10) }, (_, i) => (
            <span key={i} className={cx("h-1.5 w-1.5 rounded-full", i < scaled(progress.done, series.total_days) ? "bg-accent" : "bg-line")} />
          ))}
        </div>
        <Link href={`/series/${series.id}`} className="flex items-center text-sm font-medium text-accent">
          {progressLabel(series, progress)} <Icon.Chevron />
        </Link>
      </div>
      {latest?.caption && <p className="mt-2 px-5 text-[15px]">{latest.caption}</p>}
      {latest && (
        <div className="mt-3 flex items-center gap-3 px-5">
          {!isMine && (
            <button
              onClick={toggleFive}
              aria-pressed={fived}
              className={cx(
                "flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition active:scale-95",
                fived ? "border-accent bg-accent text-black" : "border-line text-white",
              )}
            >
              <span className={cx("text-base leading-none", pop && "animate-pop")} aria-hidden>
                🙌
              </span>
              {fived ? "High fived" : "High five"}
            </button>
          )}
          <button
            onClick={() => setOpen(latest)}
            aria-label={comments ? `${comments} comments` : "Comment"}
            className="flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold transition active:scale-95"
          >
            <span className="text-base leading-none" aria-hidden>
              💬
            </span>
            {comments || "Comment"}
          </button>
          {fives.length > 0 && (
            <span className="text-sm text-muted">
              {isMine && "🙌 "}
              {fives.length} high {fives.length === 1 ? "five" : "fives"}
            </span>
          )}
        </div>
      )}
      {open && (
        <PhotoSheet
          post={open}
          series={series}
          owner={owner}
          me={me}
          url={urls[open.photo_path]}
          onClose={() => setOpen(null)}
          onChange={onSheetChange}
          run={runs[open.id]}
          totalMetres={totalUpTo(posts, open, runs, series.activity)}
        />
      )}
    </article>
  );
}

const SPOT_COLORS = ["var(--color-accent)", "#ffffff", "#FFD60A", "#5AC8FA", "#FF8FA3"];
/** Still confetti scattered behind a finished series' post. */
function SpotlightConfetti() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      {Array.from({ length: 26 }, (_, i) => (
        <span
          key={i}
          className="absolute rounded-[2px] opacity-70"
          style={{
            left: `${(i * 37) % 100}%`,
            top: `${(i * 53) % 34}%`,
            width: 5 + (i % 3) * 2,
            height: i % 4 ? 10 : 5,
            background: SPOT_COLORS[i % SPOT_COLORS.length],
            transform: `rotate(${i * 47}deg)`,
          }}
        />
      ))}
    </div>
  );
}

function scaled(done: number, total: number) {
  return total <= 10 ? done : Math.round((done / total) * 10);
}
