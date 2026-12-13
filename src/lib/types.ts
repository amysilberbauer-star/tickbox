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
  created_at: string;
};
