import type { Post, Series } from "./types";
import { addDays, daysBetween, todayIn } from "./dates";

export type Progress = {
  done: number;
  total: number;
  toGo: number;
  today: string;
  postedToday: boolean;
  /** Missed days (daily) or short weeks (weekly) so far. */
  missed: number;
  graceLeft: number;
  /** Days in a row (daily) or weeks on target in a row (weekly). */
  streak: number;
  bestStreak: number;
  canPost: boolean;
  nextDay: number;
  /** The series hasn't started yet (scheduled for a later day). */
  upcoming: boolean;
  weekly: boolean;
  /** Weekly only: which week we're in (1-based), how many weeks planned. */
  week: number;
  weeks: number;
  doneThisWeek: number;
  /** Weekly only: this week's target is already met. */
  weekDone: boolean;
};

/** Index (0-based) of the 7-day block a date falls in, counted from the start. */
export function weekIndex(series: Series, date: string) {
  return Math.floor(daysBetween(series.start_date, date) / 7);
}

/** Works out progress for a series from its posts, matching the database rules. */
export function seriesProgress(series: Series, posts: Post[]): Progress {
  const weekly = series.frequency === "weekly";
  const today = todayIn(series.timezone);
  const dates = new Set(posts.map((p) => p.local_date));
  const done = posts.length;
  const postedToday = dates.has(today);
  const upcoming = series.status === "active" && today < series.start_date;
  const elapsed = Math.max(0, daysBetween(series.start_date, today));

  // Photos per week block.
  const perWeek = new Map<number, number>();
  for (const p of posts) {
    const w = weekIndex(series, p.local_date);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const week = Math.floor(elapsed / 7);
  const doneThisWeek = perWeek.get(week) ?? 0;
  const weeks = weekly ? Math.ceil(series.total_days / series.per_week) : 0;

  let missed: number;
  if (weekly) {
    const lastWeek = series.status === "active" ? week : Math.max(0, ...perWeek.keys());
    missed = 0;
    for (let w = 0; w < lastWeek; w++) if ((perWeek.get(w) ?? 0) < series.per_week) missed++;
  } else {
    const before = posts.filter((p) => p.local_date < today).length;
    missed = series.status === "active" ? Math.max(0, elapsed - before) : countGaps(posts);
  }
  const graceLeft = Math.max(0, series.grace_days - missed);

  let streak = 0;
  let bestStreak = 0;
  if (weekly) {
    const hit = (w: number) => (perWeek.get(w) ?? 0) >= series.per_week;
    let w = hit(week) ? week : week - 1;
    while (w >= 0 && hit(w)) {
      streak++;
      w--;
    }
    let run = 0;
    const last = Math.max(week, ...perWeek.keys(), 0);
    for (let i = 0; i <= last; i++) {
      run = hit(i) ? run + 1 : 0;
      bestStreak = Math.max(bestStreak, run);
    }
  } else {
    let cursor = postedToday ? today : addDays(today, -1);
    while (dates.has(cursor)) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    const sorted = [...dates].sort();
    let run = 0;
    sorted.forEach((d, i) => {
      run = i > 0 && daysBetween(sorted[i - 1], d) === 1 ? run + 1 : 1;
      bestStreak = Math.max(bestStreak, run);
    });
  }

  const weekDone = weekly && doneThisWeek >= series.per_week;
  const canPost =
    series.status === "active" &&
    !upcoming &&
    !postedToday &&
    !weekDone &&
    missed <= series.grace_days &&
    done < series.total_days;

  return {
    done,
    total: series.total_days,
    toGo: Math.max(0, series.total_days - done),
    today,
    postedToday,
    missed,
    graceLeft,
    streak,
    bestStreak,
    canPost,
    nextDay: Math.min(done + 1, series.total_days),
    upcoming,
    weekly,
    week: week + 1,
    weeks,
    doneThisWeek,
    weekDone,
  };
}

/** Days skipped between the first and last post of a finished series. */
function countGaps(posts: Post[]): number {
  if (posts.length < 2) return 0;
  const sorted = posts.map((p) => p.local_date).sort();
  return Math.max(0, daysBetween(sorted[0], sorted[sorted.length - 1]) + 1 - sorted.length);
}

/** "Day 3 of 7" or "Week 2 of 4 · 1 of 3 this week". */
export function progressLabel(series: Series, p: Progress): string {
  if (!p.weekly) return `Day ${p.done} of ${p.total}`;
  return `Week ${Math.min(p.week, Math.max(p.weeks, p.week))} of ${p.weeks} · ${p.doneThisWeek} of ${series.per_week} this week`;
}

/** "Run · Day 2" or "Gym · Week 1" for headings. */
export function headingLabel(series: Series, p: Progress): string {
  const name = series.name.replace(/\s+series$/i, "");
  return p.weekly ? `${name} · Week ${p.week}` : `${name} · Day ${Math.max(p.done, 1)}`;
}

/** "Every day for 7 days" or "3 times a week for 4 weeks". */
export function scheduleLabel(series: Pick<Series, "frequency" | "per_week" | "total_days">): string {
  if (series.frequency !== "weekly") return `${series.total_days} ${series.total_days === 1 ? "day" : "days"}`;
  const weeks = Math.ceil(series.total_days / series.per_week);
  return `${series.per_week}× a week · ${weeks} ${weeks === 1 ? "week" : "weeks"}`;
}
