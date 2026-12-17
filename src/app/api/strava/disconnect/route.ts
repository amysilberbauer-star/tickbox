import { accessToken, deauthorize, forgetStrava, userFromRequest } from "@/lib/server/strava";

// Disconnects Strava and deletes the Strava details we kept.
export async function POST(request: Request) {
  const me = await userFromRequest(request);
  if (!me) return new Response("Unauthorized", { status: 401 });
  const token = await accessToken(me.db, me.uid).catch(() => null);
  if (token) await deauthorize(token);
  await forgetStrava(me.db, me.uid);
  return Response.json({ disconnected: true });
}
