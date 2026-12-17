import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin";

/** Server-only helpers for talking to Strava. */

export function stravaKeys() {
  const id = process.env.STRAVA_CLIENT_ID;
  const secret = process.env.STRAVA_CLIENT_SECRET;
  if (!id || !secret) throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not set");
  return { id, secret };
}

/** The token Strava echoes back when we set up the webhook. */
export function webhookVerifyToken() {
  return createHmac("sha256", stravaKeys().secret).update("tickbox-webhook").digest("hex").slice(0, 32);
}

/** The signed-in Tickbox user from the request's Bearer token. */
export async function userFromRequest(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const db = adminClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { db, uid: data.user.id };
}

// The OAuth "state" ties Strava's answer back to the person who asked, and
// expires after 15 minutes.
export function signState(uid: string) {
  const payload = `${uid}.${Date.now()}`;
  const mac = createHmac("sha256", stravaKeys().secret).update(payload).digest("hex").slice(0, 32);
  return `${payload}.${mac}`;
}
export function readState(state: string | null) {
  const [uid, ts, mac] = (state ?? "").split(".");
  if (!uid || !ts || !mac) return null;
  const want = createHmac("sha256", stravaKeys().secret).update(`${uid}.${ts}`).digest("hex").slice(0, 32);
  if (want.length !== mac.length || !timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  if (Date.now() - Number(ts) > 15 * 60 * 1000) return null;
  return uid;
}

type TokenAnswer = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string };
};

export async function exchangeCode(code: string): Promise<TokenAnswer> {
  const { id, secret } = stravaKeys();
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: secret, code, grant_type: "authorization_code" }),
  });
  if (!res.ok) throw new Error(`Strava sign-in failed (${res.status})`);
  return res.json();
}

/** A working access token for this user, refreshed if it has run out. Null if not connected. */
export async function accessToken(db: SupabaseClient, uid: string) {
  const { data: t } = await db.from("strava_tokens").select("*").eq("user_id", uid).maybeSingle();
  if (!t) return null;
  if (new Date(t.expires_at).getTime() - Date.now() > 120_000) return t.access_token as string;
  const { id, secret } = stravaKeys();
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: secret, grant_type: "refresh_token", refresh_token: t.refresh_token }),
  });
  if (!res.ok) {
    // Access was taken back on Strava's side.
    if (res.status === 400 || res.status === 401) await forgetStrava(db, uid);
    return null;
  }
  const j: TokenAnswer = await res.json();
  await db
    .from("strava_tokens")
    .update({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: new Date(j.expires_at * 1000).toISOString() })
    .eq("user_id", uid);
  return j.access_token;
}

/** Removes the connection and every Strava detail we kept for this person. */
export async function forgetStrava(db: SupabaseClient, uid: string) {
  await db.from("post_runs").delete().eq("user_id", uid);
  await db.from("strava_tokens").delete().eq("user_id", uid);
  await db.from("strava_accounts").delete().eq("user_id", uid);
}

export async function deauthorize(token: string) {
  await fetch("https://www.strava.com/oauth/deauthorize", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export type Activity = {
  id: number;
  name: string;
  sport_type: string;
  distance: number;
  moving_time: number;
  total_elevation_gain: number;
  start_date: string;
  start_date_local: string;
  map?: { summary_polyline?: string | null };
};

async function stravaGet<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://www.strava.com/api/v3${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Strava answered ${res.status}`);
  return res.json();
}

export const getActivity = (token: string, id: number | string) => stravaGet<Activity>(token, `/activities/${id}`);

/** Activities whose local start date is `date` (YYYY-MM-DD). */
export async function activitiesOn(token: string, date: string) {
  const day = Date.parse(`${date}T00:00:00Z`) / 1000;
  // Wide window, then filter on the athlete's own local date.
  const list = await stravaGet<Activity[]>(token, `/athlete/activities?after=${day - 86400}&before=${day + 2 * 86400}&per_page=50`);
  return list.filter((a) => localDate(a) === date);
}

export const localDate = (a: Activity) => a.start_date_local.slice(0, 10);

/** Which Tickbox activity (run, walk, swim, ride) a Strava sport type is. */
export function sportGroup(sport: string) {
  if (/Run$/.test(sport)) return "run";
  if (sport === "Walk" || sport === "Hike") return "walk";
  if (sport === "Swim") return "swim";
  if (/Ride$/.test(sport) || sport === "Handcycle" || sport === "Velomobile") return "ride";
  return "other";
}
export function sportCounts(activity: string | null, sport: string) {
  return !!activity && sportGroup(sport) === activity;
}

/** The date today in a time zone, YYYY-MM-DD. */
export function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function runRow(uid: string, postId: string, a: Activity) {
  return {
    post_id: postId,
    user_id: uid,
    activity_id: a.id,
    name: a.name ?? "",
    sport_type: a.sport_type ?? "",
    distance_m: a.distance ?? 0,
    moving_s: a.moving_time ?? 0,
    elevation_m: a.total_elevation_gain ?? 0,
    polyline: a.map?.summary_polyline ?? "",
    started_at: a.start_date,
  };
}

/** What the owner's own app shows for a run. */
export function runSummary(a: Activity) {
  return {
    id: a.id,
    name: a.name,
    sport_type: a.sport_type,
    distance_m: a.distance,
    moving_s: a.moving_time,
    elevation_m: a.total_elevation_gain,
    polyline: a.map?.summary_polyline ?? "",
  };
}
