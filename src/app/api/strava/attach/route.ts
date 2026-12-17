import { accessToken, getActivity, localDate, runRow, userFromRequest } from "@/lib/server/strava";

// Attaches a Strava activity to one of the person's posts. The server
// fetches the activity itself and checks it's from the same day.
export async function POST(request: Request) {
  const me = await userFromRequest(request);
  if (!me) return new Response("Unauthorized", { status: 401 });
  const { post_id, activity_id } = (await request.json().catch(() => ({}))) as { post_id?: string; activity_id?: number };
  if (!post_id || !activity_id) return Response.json({ error: "Missing post or activity" }, { status: 400 });
  const { data: post } = await me.db.from("posts").select("id, user_id, local_date").eq("id", post_id).maybeSingle();
  if (!post || post.user_id !== me.uid) return Response.json({ error: "Post not found" }, { status: 404 });
  const token = await accessToken(me.db, me.uid).catch(() => null);
  if (!token) return Response.json({ error: "Strava isn't connected" }, { status: 409 });
  try {
    const a = await getActivity(token, activity_id);
    if (localDate(a) !== post.local_date) return Response.json({ error: "That activity is from a different day" }, { status: 400 });
    const { error } = await me.db.from("post_runs").upsert(runRow(me.uid, post.id, a));
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ attached: true });
  } catch {
    return Response.json({ error: "Couldn't reach Strava just now." }, { status: 502 });
  }
}
