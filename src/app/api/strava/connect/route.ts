import { signState, stravaKeys, userFromRequest } from "@/lib/server/strava";

// Gives the app the Strava page to send the person to.
export async function GET(request: Request) {
  const me = await userFromRequest(request);
  if (!me) return new Response("Unauthorized", { status: 401 });
  let id: string;
  try {
    id = stravaKeys().id;
  } catch {
    return Response.json({ error: "Strava isn't set up yet." }, { status: 503 });
  }
  const origin = new URL(request.url).origin;
  const url = new URL("https://www.strava.com/oauth/authorize");
  url.searchParams.set("client_id", id);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", `${origin}/api/strava/callback`);
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  url.searchParams.set("state", signState(me.uid));
  return Response.json({ url: url.toString() });
}
