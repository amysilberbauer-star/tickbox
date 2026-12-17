"use client";

import Link from "next/link";
import { ACTIVITIES, isSport, useStravaAccount } from "@/lib/strava";
import type { Activity } from "@/lib/types";
import { StravaLogo } from "./RunStats";
import { Label, Toggle, cx } from "./ui";

/** A first guess at the kind of series from its name. */
export function guessActivity(name: string): Activity | null {
  const n = name.toLowerCase();
  if (/\b(run|runs|running|jog|jogging|5k|10k|parkrun|marathon)\b/.test(n)) return "run";
  if (/\b(walk|walks|walking|hike|hiking|steps)\b/.test(n)) return "walk";
  if (/\b(swim|swims|swimming|laps)\b/.test(n)) return "swim";
  if (/\b(cycle|cycling|bike|biking|ride|rides|riding)\b/.test(n)) return "ride";
  if (/\b(read|reading|book|books|pages)\b/.test(n)) return "read";
  return null;
}

/** "What kind of series?" with the optional Strava switch for the sports. */
export function ActivityPicker({
  userId,
  activity,
  onActivity,
  useStrava,
  onUseStrava,
}: {
  userId: string | undefined;
  activity: Activity | null;
  onActivity: (a: Activity | null) => void;
  useStrava: boolean;
  onUseStrava: (on: boolean) => void;
}) {
  const { account } = useStravaAccount(userId);
  const chip = (on: boolean) =>
    cx("h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium", on ? "border-accent bg-accent text-black" : "border-line bg-card");
  return (
    <div>
      <Label>Kind of series</Label>
      <div className="flex flex-wrap gap-2">
        {ACTIVITIES.map((a) => (
          <button key={a.id} type="button" onClick={() => onActivity(activity === a.id ? null : a.id)} className={chip(activity === a.id)}>
            {a.emoji} {a.label}
          </button>
        ))}
        <button type="button" onClick={() => onActivity(null)} className={chip(activity === null)}>
          Other
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {activity === "read"
          ? "You can add pages read to your photos if you like. It's optional."
          : activity
            ? "You can add distance and time to your photos if you like. It's optional."
            : "Running, walking, swimming, cycling and reading series can show stats on photos."}
      </p>
      {isSport(activity) && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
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
          {account && <Toggle checked={useStrava} onChange={onUseStrava} label="Add my Strava" />}
        </div>
      )}
    </div>
  );
}
