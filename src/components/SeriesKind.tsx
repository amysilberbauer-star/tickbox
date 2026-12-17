"use client";

import Link from "next/link";
import { ACTIVITIES, isSport, useStravaAccount } from "@/lib/strava";
import type { Activity } from "@/lib/types";
import { StravaLogo } from "./RunStats";
import { Toggle, cx } from "./ui";

/** A first guess at the kind of series from its name. */
export function guessActivity(name: string): Activity | null {
  const n = name.toLowerCase();
  if (/\b(run|runs|running|jog|jogging|5k|10k|parkrun|marathon)\b/.test(n))
    return "run";
  if (/\b(walk|walks|walking|hike|hiking|steps)\b/.test(n)) return "walk";
  if (/\b(swim|swims|swimming|laps)\b/.test(n)) return "swim";
  if (/\b(cycle|cycling|bike|biking|ride|rides|riding)\b/.test(n))
    return "ride";
  if (/\b(read|reading|book|books|pages)\b/.test(n)) return "read";
  return null;
}

/** "Add my Strava" for running, walking, swimming and cycling series. */
export function StravaToggle({
  userId,
  activity,
  useStrava,
  onUseStrava,
  className,
}: {
  userId: string | undefined;
  activity: Activity | null;
  useStrava: boolean;
  onUseStrava: (on: boolean) => void;
  className?: string;
}) {
  const { account } = useStravaAccount(userId);
  if (!isSport(activity)) return null;
  return (
    <div
      className={cx(
        "flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3",
        className,
      )}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FC4C02]">
        <StravaLogo />
      </span>
      <div className="flex-1">
        <div className="text-[15px] font-semibold">Add my Strava</div>
        <div className="text-xs text-muted">
          {account ? (
            "Adds your route and stats to your photos. Only you see them."
          ) : (
            <>
              <Link href="/settings" className="font-semibold text-accent">
                Connect Strava in Settings
              </Link>{" "}
              to use this.
            </>
          )}
        </div>
      </div>
      {account && (
        <Toggle
          checked={useStrava}
          onChange={onUseStrava}
          label="Add my Strava"
        />
      )}
    </div>
  );
}

/**
 * One compact row with a dropdown (a scroll wheel on iPhone): which stats
 * the photos can show. Filled in from the series name.
 */
export function KindSelect({ activity, onChange }: { activity: Activity | null; onChange: (a: Activity | null) => void }) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
      <span className="flex-1">
        <span className="block text-[15px] font-semibold">Stats on photos</span>
        <span className="block text-xs text-muted">
          {activity === "read" ? "Pages read, if you want to add them" : activity ? "Distance and time, if you want to add them" : "No stats for this series"}
        </span>
      </span>
      <span className="relative">
        <select
          value={activity ?? ""}
          onChange={(e) => onChange((e.target.value || null) as Activity | null)}
          className="h-9 appearance-none rounded-full border border-line bg-card-2 pl-4 pr-8 text-sm font-semibold outline-none focus:border-accent"
          aria-label="Kind of series"
        >
          {ACTIVITIES.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
          <option value="">None</option>
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted" aria-hidden>
          ▾
        </span>
      </span>
    </label>
  );
}
