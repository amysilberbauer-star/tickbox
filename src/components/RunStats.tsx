import { formatDistance, formatDuration, formatPace, routePath } from "@/lib/runFormat";
import type { Activity, Post, PostRun } from "@/lib/types";
import { cx } from "./ui";

/** Metres of a typed-in stat: km for most, metres for swimming. */
export function typedMetres(post: Pick<Post, "stat_value">, activity: Activity | null) {
  if (!post.stat_value) return 0;
  return activity === "swim" ? Number(post.stat_value) : Number(post.stat_value) * 1000;
}

/** Distance as shown: "5.2 km", or "1,200 m" for a swim under 10 km. */
export function distanceParts(metres: number, activity: Activity | null) {
  if (activity === "swim" && metres < 10_000) return { value: Math.round(metres).toLocaleString("en-GB"), unit: "m" };
  return { value: formatDistance(metres), unit: "km" };
}

export function RouteIcon({ polyline, size, className }: { polyline: string; size: number; className?: string }) {
  const d = routePath(polyline, size, size * 0.1);
  if (!d) return null;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" className={className} aria-hidden>
      <path d={d} stroke="var(--color-accent)" strokeWidth={Math.max(1.5, size / 18)} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Metres and seconds for one post: your own Strava activity if there is one, else what was typed in. */
export function postStats(post: Post, run: PostRun | undefined, activity: Activity | null) {
  if (activity === "read") return { metres: Number(post.stat_value ?? 0), seconds: 0 }; // pages
  return run ? { metres: run.distance_m, seconds: run.moving_s } : { metres: typedMetres(post, activity), seconds: post.stat_seconds ?? 0 };
}

/**
 * Stats in the corner of a photo: the distance big, then time and pace (or
 * the series total so far) underneath, and the route when it's your own
 * Strava activity.
 */
export function StatsOverlay({
  post,
  run,
  activity,
  totalMetres,
  size = "sm",
}: {
  post: Post;
  run?: PostRun;
  activity: Activity | null;
  /** The series total up to and including this photo (metres, or pages for reading). */
  totalMetres?: number;
  size?: "sm" | "lg";
}) {
  if (!activity) return null;
  if (activity === "read") return <PagesOverlay pages={Number(post.stat_value ?? 0)} total={totalMetres} big={size === "lg"} />;
  const { metres, seconds } = postStats(post, run, activity);
  if (!metres && !seconds) return null;
  const big = size === "lg";
  const dist = metres ? distanceParts(metres, activity) : null;
  const time = seconds ? (seconds >= 3600 || run ? formatDuration(seconds) : `${Math.round(seconds / 60)} min`) : "";
  const extra =
    activity === "run" || activity === "walk"
      ? formatPace(metres, seconds)
      : totalMetres && totalMetres > metres
        ? `${formatDistance(totalMetres)} km total`
        : "";
  const line = [time, extra].filter(Boolean).join(" · ");
  // Bottom right, lifted above the date stamp burned into the bottom of the photo.
  return (
    <div
      className={cx(
        "pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-end bg-gradient-to-t from-black/60 to-transparent",
        big ? "px-3 pt-12 pb-[14%]" : "px-1.5 pt-6 pb-[14%]",
      )}
    >
      {run?.polyline && (
        <span className={cx("mb-1.5 bg-black/55", big ? "rounded-xl p-1.5" : "rounded-md p-0.5")}>
          <RouteIcon polyline={run.polyline} size={big ? 52 : 20} />
        </span>
      )}
      <span className="min-w-0 text-right leading-none [text-shadow:0_1px_6px_rgba(0,0,0,.6)]">
        {dist && (
          <span className={cx("block font-black tracking-tight", big ? "text-[34px]" : "text-[17px]")}>
            {dist.value}
            <span className={cx("font-bold", big ? "text-base" : "text-[10px]")}> {dist.unit}</span>
          </span>
        )}
        {line && <span className={cx("mt-1 block font-semibold", big ? "text-[13px]" : "text-[9px]")}>{line}</span>}
      </span>
    </div>
  );
}

function PagesOverlay({ pages, total, big }: { pages: number; total?: number; big: boolean }) {
  if (!pages) return null;
  return (
    <div className={cx("pointer-events-none absolute inset-x-0 bottom-0 flex justify-end bg-gradient-to-t from-black/60 to-transparent", big ? "px-3 pt-12 pb-[14%]" : "px-1.5 pt-6 pb-[14%]")}>
      <span className="text-right leading-none [text-shadow:0_1px_6px_rgba(0,0,0,.6)]">
        <span className={cx("block font-black tracking-tight", big ? "text-[34px]" : "text-[17px]")}>
          {Math.round(pages).toLocaleString("en-GB")}
          <span className={cx("font-bold", big ? "text-base" : "text-[10px]")}> {pages === 1 ? "page" : "pages"}</span>
        </span>
        {total && total > pages ? (
          <span className={cx("mt-1 block font-semibold", big ? "text-[13px]" : "text-[9px]")}>{Math.round(total).toLocaleString("en-GB")} pages so far</span>
        ) : null}
      </span>
    </div>
  );
}

/** Running total for a series (metres, or pages for reading), up to and including `upTo`. */
export function totalUpTo(posts: Post[], upTo: Post, runs: Record<string, PostRun>, activity: Activity | null) {
  return posts
    .filter((p) => p.day_number <= upTo.day_number)
    .reduce((sum, p) => sum + postStats(p, runs[p.id], activity).metres, 0);
}

/** The Strava credit their rules ask for, under a photo with Strava stats. */
export function StravaCredit({ className }: { className?: string }) {
  return (
    <p className={cx("flex items-center gap-1.5 text-[11px] text-muted", className)}>
      <span className="font-bold text-[#FC4C02]">▲</span> Powered by Strava · only you see your Strava stats
    </p>
  );
}

export function StravaLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M15.4 17.9l-2.1-4.1h-3.1l5.2 10.2 5.1-10.2h-3.1z" />
      <path d="M10.4 0L3.5 13.8h4.1l2.8-5.5 2.8 5.5h4.1z" />
    </svg>
  );
}
