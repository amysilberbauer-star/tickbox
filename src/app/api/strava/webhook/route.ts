import { after } from "next/server";
import { adminClient } from "@/lib/server/admin";
import { pushTo } from "@/lib/server/sendPush";
import { accessToken, forgetStrava, getActivity, localDate, runRow, sportCounts, todayIn, webhookVerifyToken } from "@/lib/server/strava";
import { formatDistance, formatDuration } from "@/lib/runFormat";

// Strava checks this address once when the webhook is set up.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === webhookVerifyToken()) {
    return Response.json({ "hub.challenge": q.get("hub.challenge") });
  }
  return new Response("Forbidden", { status: 403 });
}

type StravaEvent = {
  object_type: "activity" | "athlete";
  object_id: number;
  aspect_type: "create" | "update" | "delete";
  owner_id: number;
  updates?: Record<string, string>;
};

// Strava calls this when someone adds an activity or takes back access.
// We must answer within 2 seconds, so the work happens after the reply.
export async function POST(request: Request) {
  const event = (await request.json().catch(() => null)) as StravaEvent | null;
  if (event) {
    const origin = new URL(request.url).origin;
    after(() => handle(event, origin).catch(() => {}));
  }
  return new Response("ok");
}

async function handle(e: StravaEvent, origin: string) {
  const db = adminClient();
  const { data: acct } = await db.from("strava_accounts").select("user_id").eq("athlete_id", e.owner_id).maybeSingle();
  if (!acct) return;
  const uid: string = acct.user_id;

  if (e.object_type === "athlete" && e.updates?.authorized === "false") {
    await forgetStrava(db, uid);
    return;
  }
  if (e.object_type === "activity" && e.aspect_type === "delete") {
    await db.from("post_runs").delete().eq("user_id", uid).eq("activity_id", e.object_id);
    return;
  }
  if (e.object_type !== "activity" || e.aspect_type !== "create") return;

  const seen = await db.from("strava_events_seen").upsert({ activity_id: e.object_id }, { ignoreDuplicates: true }).select();
  if (!seen.data?.length) return; // already handled

  const token = await accessToken(db, uid);
  if (!token) return;
  const a = await getActivity(token, e.object_id);
  const date = localDate(a);

  const { data: list } = await db.from("series").select("*").eq("user_id", uid).eq("status", "active").eq("use_strava", true);
  const series = (list ?? []).filter((s) => sportCounts(s.activity, a.sport_type));
  if (!series.length) return;

  const nudge: { id: string; name: string; day: number; weekly: boolean }[] = [];
  for (const s of series) {
    const { data: posts } = await db.from("posts").select("id, local_date").eq("series_id", s.id);
    const sameDay = (posts ?? []).find((p) => p.local_date === date);
    if (sameDay) {
      // Photo already posted: add the run to it if it has none.
      const { data: has } = await db.from("post_runs").select("post_id").eq("post_id", sameDay.id).maybeSingle();
      if (!has) await db.from("post_runs").insert(runRow(uid, sameDay.id, a));
    } else if (date === todayIn(s.timezone) && s.start_date <= date) {
      nudge.push({ id: s.id, name: s.name, day: (posts ?? []).length + 1, weekly: s.frequency === "weekly" });
    }
  }
  if (!nudge.length) return;

  const first = nudge[0];
  const verb = /Ride$/.test(a.sport_type) ? "ride" : /Walk|Hike/.test(a.sport_type) ? "walk" : "run";
  await pushTo(db, origin, uid, {
    title: `Nice ${verb}! ${formatDistance(a.distance)} km in ${formatDuration(a.moving_time)}`,
    body:
      nudge.length > 1
        ? "Snap today's photo to tick it off. Your run is added for you."
        : first.weekly
          ? `Snap a photo to log it in ${first.name}. Your ${verb} is added for you.`
          : `Snap today's photo to tick off Day ${first.day} of ${first.name}.`,
    url: nudge.length > 1 ? "/" : `/series/${first.id}/post`,
    tag: `strava-${a.id}`,
  });
}
