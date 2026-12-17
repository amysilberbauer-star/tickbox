import { adminClient } from "@/lib/server/admin";
import { exchangeCode, readState } from "@/lib/server/strava";

// Strava sends the person back here after they allow (or cancel) access.
export async function GET(request: Request) {
  const u = new URL(request.url);
  const back = (result: string) => Response.redirect(`${u.origin}/settings?strava=${result}`, 303);
  const uid = readState(u.searchParams.get("state"));
  const code = u.searchParams.get("code");
  if (u.searchParams.get("error") || !code) return back("cancelled");
  if (!uid) return back("expired");
  if (!(u.searchParams.get("scope") ?? "").includes("activity:read")) return back("noactivities");

  try {
    const t = await exchangeCode(code);
    if (!t.athlete?.id) return back("failed");
    const db = adminClient();
    // One Strava account per Tickbox account: free it from anyone else first.
    const { data: other } = await db.from("strava_accounts").select("user_id").eq("athlete_id", t.athlete.id).maybeSingle();
    if (other && other.user_id !== uid) {
      await db.from("post_runs").delete().eq("user_id", other.user_id);
      await db.from("strava_tokens").delete().eq("user_id", other.user_id);
      await db.from("strava_accounts").delete().eq("user_id", other.user_id);
    }
    const name = [t.athlete.firstname, t.athlete.lastname ? `${t.athlete.lastname[0]}.` : ""].filter(Boolean).join(" ");
    const a = await db
      .from("strava_accounts")
      .upsert({ user_id: uid, athlete_id: t.athlete.id, athlete_name: name, connected_at: new Date().toISOString() });
    const k = await db.from("strava_tokens").upsert({
      user_id: uid,
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      expires_at: new Date(t.expires_at * 1000).toISOString(),
    });
    if (a.error || k.error) return back("failed");
    return back("connected");
  } catch {
    return back("failed");
  }
}
