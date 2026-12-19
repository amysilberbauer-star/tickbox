"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchNotifications, markAllRead, type Notification } from "@/lib/social";
import { shortDate } from "@/lib/dates";
import type { Profile } from "@/lib/types";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar, Header, Spinner, cx } from "@/components/ui";

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <Notifications />
    </RequireAuth>
  );
}

type Data = Awaited<ReturnType<typeof fetchNotifications>>;

function Notifications() {
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    let live = true;
    fetchNotifications().then((d) => {
      if (!live) return;
      setData(d);
      // Opening the list marks everything as read (the dots stay until next visit).
      markAllRead();
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Notifications" back="/" />
      <div className="px-5 pb-10">
        {data === null ? (
          <Spinner />
        ) : data.list.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted">
            Nothing yet. When friends give you a high five, comment or congratulate you, it shows up here.
          </p>
        ) : (
          data.list.map((n) => {
            const actor = data.actors.get(n.actor_id);
            if (!actor) return null;
            return <Row key={n.id} n={n} actor={actor} data={data} />;
          })
        )}
      </div>
    </main>
  );
}

function Row({ n, actor, data }: { n: Notification; actor: Profile; data: Data }) {
  if (n.kind === "grace_used" || n.kind === "ended_early") {
    const ended = n.kind === "ended_early";
    return (
      <Link href={n.series_id ? `/series/${n.series_id}` : "/"} className="flex items-start gap-3 border-b border-line py-3">
        <span
          className={cx(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg",
            ended ? "bg-danger/15" : "bg-accent/15",
          )}
          aria-hidden
        >
          {ended ? "⏹" : "⏳"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{ended ? "Series ended early" : data.series.get(n.series_id ?? "")?.frequency === "weekly" ? "You missed a week, but you're still in it 💪" : "You missed a day, but you're still in it 💪"}</p>
          <p className="text-sm leading-snug text-white/85">{n.preview}</p>
          <p className="mt-0.5 text-xs text-muted">{timeAgo(n.created_at)}</p>
        </div>
        <span className={cx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-accent")} />
      </Link>
    );
  }
  const series = n.series_id ? data.series.get(n.series_id) : undefined;
  const post = n.post_id ? data.posts.get(n.post_id) : undefined;
  const seriesName = series?.name;
  let text: React.ReactNode;
  let sub = "";
  let href = `/u/${actor.username}`;
  switch (n.kind) {
    case "high_five":
      text = <>gave you a high five 🙌</>;
      if (seriesName && post)
        sub = `${seriesName} · ${series?.frequency === "weekly" ? shortDate(post.local_date) : `Day ${post.day_number}`}`;
      if (n.series_id) href = `/series/${n.series_id}${n.post_id ? `?photo=${n.post_id}` : ""}`;
      break;
    case "congrats":
      text = <>congratulated you on finishing {seriesName ?? "your series"} 🎉</>;
      if (n.series_id) href = `/series/${n.series_id}/complete`;
      break;
    case "comment":
      text = <>commented: {n.preview}</>;
      if (seriesName && post)
        sub = `${seriesName} · ${series?.frequency === "weekly" ? shortDate(post.local_date) : `Day ${post.day_number}`}`;
      if (n.series_id) href = `/series/${n.series_id}${n.post_id ? `?photo=${n.post_id}` : ""}`;
      break;
    case "group_post":
      text = <>posted {n.preview ?? "a photo"} 💪</>;
      if (seriesName) sub = seriesName;
      href = series?.challenge_id ? `/challenge/${series.challenge_id}` : n.series_id ? `/series/${n.series_id}` : href;
      break;
    case "challenge_join":
      text = <>joined your challenge{seriesName ? ` “${seriesName}”` : ""} 💪</>;
      href = series?.challenge_id ? `/challenge/${series.challenge_id}` : n.series_id ? `/series/${n.series_id}` : href;
      break;
    case "follow_request":
      text = <>wants to follow you</>;
      href = "/friends";
      break;
    case "follow":
      text = <>started following you</>;
      break;
    case "follow_accepted":
      text = <>accepted your follow request</>;
      break;
  }
  return (
    <Link href={href} className="flex items-center gap-3 border-b border-line py-3">
      <Avatar name={actor.display_name} size={40} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug">
          <b>{actor.display_name}</b> {text}
        </p>
        <p className="text-xs text-muted">
          {sub ? `${sub} · ` : ""}
          {timeAgo(n.created_at)}
        </p>
      </div>
      <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-accent")} />
    </Link>
  );
}

function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `${days}d ago` : shortDate(iso.slice(0, 10));
}
