import { stravaKeys, webhookVerifyToken } from "@/lib/server/strava";

// One-off: tells Strava to let Tickbox know about new activities.
// Called once from the Supabase SQL editor with the CRON_SECRET.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { id, secret: clientSecret } = stravaKeys();
  const origin = new URL(request.url).origin.replace(/^http:/, "https:");
  const body = new URLSearchParams({
    client_id: id,
    client_secret: clientSecret,
    callback_url: `${origin}/api/strava/webhook`,
    verify_token: webhookVerifyToken(),
  });
  const res = await fetch("https://www.strava.com/api/v3/push_subscriptions", { method: "POST", body });
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { "content-type": "application/json" } });
}
