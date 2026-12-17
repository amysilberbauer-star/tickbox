import * as webpush from "web-push";
import { adminClient } from "@/lib/server/admin";

// Phone alerts may only go to the real push services of Apple, Google,
// Mozilla and Microsoft, never to an address someone typed in.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.mozilla\.com$/, /\.mozaws\.net$/, /\.notify\.windows\.com$/];
function isPushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

// Called every 5 minutes by the scheduled job in Supabase. Sends reminders
// that are due and phone alerts for new in-app notifications.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return Response.json({ error: "VAPID keys are not set" }, { status: 500 });
  webpush.setVapidDetails(new URL(request.url).origin.replace(/^http:/, "https:"), pub, priv);

  const db = adminClient();
  // Missed-day notices first, so they go out in this same run.
  const missed = await db.rpc("check_missed_days");
  if (missed.error) return Response.json({ error: missed.error.message }, { status: 500 });
  const [reminders, alerts] = await Promise.all([
    db.rpc("reminders_due"),
    db.rpc("pending_push_notifications"),
  ]);
  if (reminders.error || alerts.error) {
    return Response.json({ error: reminders.error?.message ?? alerts.error?.message }, { status: 500 });
  }

  type Msg = { user_id: string; title: string; body: string; url: string; tag?: string };
  const messages: Msg[] = [
    ...(reminders.data ?? []).map((r: { user_id: string; series_id: string; kind: string; title: string; body: string }) => ({
      user_id: r.user_id,
      title: r.title,
      body: r.body,
      url: `/series/${r.series_id}`,
      tag: `${r.kind}-${r.series_id}`,
    })),
    ...(alerts.data ?? []).map((a: { user_id: string; title: string; body: string; url: string }) => ({ ...a })),
  ];
  if (!messages.length) return Response.json({ sent: 0 });

  const userIds = [...new Set(messages.map((m) => m.user_id))];
  const { data: all } = await db.from("push_subscriptions").select("*").in("user_id", userIds);
  const subs = (all ?? []).filter((s) => isPushService(s.endpoint));

  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    messages.flatMap((m) =>
      subs
        .filter((s) => s.user_id === m.user_id)
        .map(async (s) => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }),
              { TTL: 60 * 60 * 6 },
            );
            sent++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) gone.push(s.id); // phone unsubscribed
          }
        }),
    ),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
  return Response.json({ messages: messages.length, sent, removed: gone.length });
}
