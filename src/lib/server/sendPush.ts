import * as webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.mozilla\.com$/, /\.mozaws\.net$/, /\.notify\.windows\.com$/];
const isPushService = (endpoint: string) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
};

/** Sends one phone alert to every phone this person turned notifications on for. */
export async function pushTo(
  db: SupabaseClient,
  origin: string,
  userId: string,
  msg: { title: string; body: string; url: string; tag?: string },
) {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return 0;
  webpush.setVapidDetails(origin.replace(/^http:/, "https:"), pub, priv);
  const { data } = await db.from("push_subscriptions").select("*").eq("user_id", userId);
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    (data ?? [])
      .filter((s) => isPushService(s.endpoint))
      .map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
            TTL: 60 * 60 * 6,
          });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.id);
        }
      }),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
  return sent;
}
