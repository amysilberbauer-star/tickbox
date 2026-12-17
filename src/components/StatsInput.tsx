"use client";

import type { Activity } from "@/lib/types";

export type StatsDraft = { distance: string; minutes: string };

export const emptyStats: StatsDraft = { distance: "", minutes: "" };

export function statsUnit(activity: Activity) {
  return activity === "read" ? "pages" : activity === "swim" ? "m" : "km";
}

/** The draft as database values, or an error to show. */
export function readStats(d: StatsDraft, activity: Activity): { stat_value: number | null; stat_seconds: number | null } | string {
  const dist = d.distance.trim().replace(",", ".");
  const mins = d.minutes.trim().replace(",", ".");
  const value = dist ? Number(dist) : null;
  const minutes = mins ? Number(mins) : null;
  const max = activity === "swim" ? 100000 : activity === "read" ? 5000 : 1000;
  if (value !== null && (!isFinite(value) || value <= 0 || value > max))
    return activity === "read" ? "Check the number of pages." : `Check the distance (${statsUnit(activity)}).`;
  if (activity === "read") return { stat_value: value === null ? null : Math.round(value), stat_seconds: null };
  if (minutes !== null && (!isFinite(minutes) || minutes <= 0 || minutes > 2880)) return "Check the time in minutes.";
  return {
    stat_value: value === null ? null : Math.round(value * 100) / 100,
    stat_seconds: minutes === null ? null : Math.round(minutes * 60),
  };
}

export function draftFrom(value: number | null, seconds: number | null): StatsDraft {
  return { distance: value ? String(Number(value)) : "", minutes: seconds ? String(Math.round(seconds / 60)) : "" };
}

/** What friends see, in words: "5.2 km · 31 min", "24 pages". */
export function statsText(activity: Activity, value: number | null, seconds: number | null) {
  return [
    value ? `${Number(value).toLocaleString("en-GB")} ${statsUnit(activity)}` : "",
    seconds && activity !== "read" ? `${Math.round(seconds / 60)} min` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Distance and time boxes (pages for reading). Friends see what's typed here. */
export function StatsInput({ activity, value, onChange }: { activity: Activity; value: StatsDraft; onChange: (d: StatsDraft) => void }) {
  const unit = statsUnit(activity);
  const box =
    "w-full rounded-2xl border border-line bg-card py-3 pl-4 pr-16 text-[15px] outline-none placeholder:text-muted focus:border-accent";
  if (activity === "read")
    return (
      <label className="relative block w-1/2">
        <span className="sr-only">Pages read</span>
        <input
          inputMode="numeric"
          placeholder="24"
          value={value.distance}
          onChange={(e) => onChange({ ...value, distance: e.target.value.slice(0, 5) })}
          className={box}
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">pages</span>
      </label>
    );
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="relative block">
        <span className="sr-only">Distance in {unit === "m" ? "metres" : "km"}</span>
        <input
          inputMode="decimal"
          placeholder={unit === "m" ? "1200" : "5.2"}
          value={value.distance}
          onChange={(e) => onChange({ ...value, distance: e.target.value.slice(0, 8) })}
          className={box}
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
      </label>
      <label className="relative block">
        <span className="sr-only">Time in minutes</span>
        <input
          inputMode="numeric"
          placeholder="30"
          value={value.minutes}
          onChange={(e) => onChange({ ...value, minutes: e.target.value.slice(0, 5) })}
          className={box}
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">min</span>
      </label>
    </div>
  );
}
