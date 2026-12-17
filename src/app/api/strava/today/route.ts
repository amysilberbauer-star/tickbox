import { accessToken, activitiesOn, runSummary, sportCounts, todayIn, userFromRequest } from "@/lib/server/strava";

// Today's Strava activities that count for one of the person's series.
// Only ever shown to that person.
export async function GET(request: Request) {
  const me = await userFromRequest(request);
  if (!me) return new Response("Unauthorized", { status: 401 });
  const seriesId = new URL(request.url).searchParams.get("series");
  const { data: s } = await me.db.from("series").select("*").eq("id", seriesId ?? "").eq("user_id", me.uid).maybeSingle();
  if (!s) return Response.json({ error: "Series not found" }, { status: 404 });
  let token: string | null = null;
  try {
    token = await accessToken(me.db, me.uid);
  } catch {
    return Response.json({ connected: true, runs: [], error: "Strava isn't set up yet." });
  }
  if (!token) return Response.json({ connected: false, runs: [] });
  try {
    const list = await activitiesOn(token, todayIn(s.timezone));
    const runs = list.filter((a) => sportCounts(s.activity, a.sport_type)).map(runSummary);
    return Response.json({ connected: true, runs });
  } catch {
    return Response.json({ connected: true, runs: [], error: "Couldn't reach Strava just now." });
  }
}
