export type Profile = {
  id: string;
  username: string;
  display_name: string;
  is_private: boolean;
  notify_congrats: boolean;
};

export type SeriesStatus = "active" | "completed" | "ended_early";

export type Series = {
  id: string;
  user_id: string;
  name: string;
  total_days: number;
  reminder_time: string;
  evening_nudge: boolean;
  reason: string;
  timezone: string;
  start_date: string;
  grace_days: number;
  challenge_id: string | null;
  /** "daily": a photo every day. "weekly": per_week photos a week. */
  frequency: "daily" | "weekly";
  per_week: number;
  /** Running, walking, swimming, cycling or reading series can show stats on photos. */
  activity: Activity | null;
  /** Add the owner's Strava activity to each photo (only the owner sees it). */
  use_strava: boolean;
  status: SeriesStatus;
  completed_at: string | null;
  ended_at: string | null;
  created_at: string;
};

export type Post = {
  id: string;
  series_id: string;
  user_id: string;
  day_number: number;
  local_date: string;
  taken_at: string;
  photo_path: string;
  caption: string;
  /** Typed-in stats, friends can see these. km (metres for swimming, pages for reading). */
  stat_value: number | null;
  stat_seconds: number | null;
  created_at: string;
};

export type Activity = "run" | "walk" | "swim" | "ride" | "read";

/** A Strava activity on one of your own posts. Only you can see these. */
export type PostRun = {
  post_id: string;
  activity_id: number;
  name: string;
  sport_type: string;
  distance_m: number;
  moving_s: number;
  elevation_m: number;
  polyline: string;
};
