import type { Post, Series } from "./types";
import { addDays, daysBetween, todayIn } from "./dates";

export type Progress = {
  done: number;
  total: number;
  toGo: number;
  today: string;
  postedToday: boolean;
  missed: number;
  graceLeft: number;
  streak: number;
  bestStreak: number;
  canPost: boolean;
  nextDay: number;
  /** The series hasn't started yet (scheduled for a later day). */
  upcoming: boolean;
};

/** Works out progress for a series from its posts, matching the database rules. */
export function seriesProgress(series: Series, posts: Post[]): Progress {
  const today = todayIn(series.timezone);
  const dates = new Set(posts.map((p) => p.local_date));
  const done = posts.length;
  const postedToday = dates.has(today);
  const before = posts.filter((p) => p.local_date < today).length;
  const elapsed = Math.max(0, daysBetween(series.start_date, today));
  const missed =
    series.status === "active" ? Math.max(0, elapsed - before) : countGaps(posts);
  const graceLeft = Math.max(0, series.grace_days - missed);

  // Current streak: consecutive posted days ending today (or yesterday, if
  // today's photo isn't in yet).
  let streak = 0;
  let cursor = postedToday ? today : addDays(today, -1);
  while (dates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...dates].sort();
  let bestStreak = 0;
  let run = 0;
  sorted.forEach((d, i) => {
    run = i > 0 && daysBetween(sorted[i - 1], d) === 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
  });

  const upcoming = series.status === "active" && today < series.start_date;
  const canPost =
    series.status === "active" && !upcoming && !postedToday && missed <= series.grace_days && done < series.total_days;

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
  };
}

/** Days skipped between the first and last post of a finished series. */
function countGaps(posts: Post[]): number {
  if (posts.length < 2) return 0;
  const sorted = posts.map((p) => p.local_date).sort();
  return Math.max(0, daysBetween(sorted[0], sorted[sorted.length - 1]) + 1 - sorted.length);
}
