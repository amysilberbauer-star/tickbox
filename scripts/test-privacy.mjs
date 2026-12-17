// Checks the database rules and privacy policies against a local Supabase.
// Run: npx supabase start && node scripts/test-privacy.mjs
import { createClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";

const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_ANON_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const DB = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

let failures = 0;
function check(name, ok) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
}
const sql = (q) => execSync(`psql "${DB}" -qtAc ${JSON.stringify(q)}`).toString().trim();
const client = () => createClient(URL, KEY, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const jpeg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });

async function user(name, isPrivate) {
  const c = client();
  const { data, error } = await c.auth.signUp({
    email: `${name}-${run}@example.com`,
    password: "password123",
    options: { data: { display_name: name, username: `${name}_${run}`, is_private: isPrivate } },
  });
  if (error) throw error;
  return { c, id: data.user.id };
}

// The suite creates far more series than a person would; reset the rate
// limits as it goes (they have their own tests at the end).
const resetRates = () => sql("delete from rate_events");

async function post(u, seriesId, caption = "hi") {
  resetRates();
  const path = `${u.id}/${seriesId}/${crypto.randomUUID()}.jpg`;
  const up = await u.c.storage.from("photos").upload(path, jpeg, { contentType: "image/jpeg" });
  if (up.error) return { error: up.error };
  const r = await u.c.from("posts").insert({ series_id: seriesId, photo_path: path, caption }).select().single();
  return { ...r, path };
}

const amy = await user("amy", true);
const bo = await user("bo", false);
const cy = await user("cy", true);
const anon = client();

check("username check sees taken name", (await anon.rpc("username_available", { name: `amy_${run}` })).data === false);
check("profile created from sign-up", (await amy.c.from("profiles").select("is_private").eq("id", amy.id).single()).data?.is_private === true);

// --- Series and posting rules
const { data: s1 } = await amy.c
  .from("series")
  .insert({ name: "Run series", total_days: 7, reason: "Feel strong", timezone: "Europe/London", start_date: "2020-01-01", status: "completed" })
  .select()
  .single();
check("series starts today and active, whatever the client sends", s1.status === "active" && s1.start_date === sql(`select (now() at time zone 'Europe/London')::date`));

const p1 = await post(amy, s1.id);
check("first post is day 1", p1.data?.day_number === 1);
const p1b = await post(amy, s1.id);
check("second post on the same day is refused", !!p1b.error);
check("cannot mark own series completed", !!(await amy.c.from("series").update({ status: "completed" }).eq("id", s1.id).select()).error);
check("cannot change number of days", !!(await amy.c.from("series").update({ total_days: 1 }).eq("id", s1.id).select()).error);
check("can edit reason", !(await amy.c.from("series").update({ reason: "Feel great" }).eq("id", s1.id)).error);
check("cannot post to someone else's series", !!(await post(bo, s1.id)).error);
const sneaky = await bo.c.from("posts").insert({ series_id: s1.id, photo_path: `${amy.id}/${s1.id}/x.jpg` });
check("cannot insert a post into someone else's series directly", !!sneaky.error);
const upOther = await bo.c.storage.from("photos").upload(`${amy.id}/${s1.id}/evil.jpg`, jpeg, { contentType: "image/jpeg" });
check("cannot upload into someone else's photo folder", !!upOther.error);

// --- Private account: hidden until a follow is approved
const seenBy = async (u, id) => ((await u.c.from("series").select("id").eq("id", id)).data ?? []).length === 1;
const postsSeenBy = async (u, id) => ((await u.c.from("posts").select("id").eq("series_id", id)).data ?? []).length;
const photoSeenBy = async (u, path) => !(await u.c.storage.from("photos").createSignedUrl(path, 60)).error;

check("stranger cannot see private series", !(await seenBy(bo, s1.id)));
check("stranger cannot see private posts", (await postsSeenBy(bo, s1.id)) === 0);
check("stranger cannot get private photo link", !(await photoSeenBy(bo, p1.path)));
check("signed-out visitor sees nothing", ((await anon.from("series").select("id")).data ?? []).length === 0);

await bo.c.from("follows").insert({ follower_id: bo.id, followee_id: amy.id, status: "accepted" });
const f = (await bo.c.from("follows").select("status").eq("followee_id", amy.id).single()).data;
check("follow request to private account is pending", f?.status === "pending");
check("pending follower still cannot see series", !(await seenBy(bo, s1.id)));
check("follower cannot approve own request", ((await bo.c.from("follows").update({ status: "accepted" }).eq("followee_id", amy.id).select()).data ?? []).length === 0);
await amy.c.from("follows").update({ status: "accepted" }).eq("follower_id", bo.id).eq("followee_id", amy.id);
check("approved follower sees current series", await seenBy(bo, s1.id));
check("approved follower sees posts", (await postsSeenBy(bo, s1.id)) === 1);
check("approved follower gets photo link", await photoSeenBy(bo, p1.path));
check("non-follower still cannot see", !(await seenBy(cy, s1.id)));

// --- High fives and notifications
const notes = async (u, kind) => ((await u.c.from("notifications").select("*").eq("kind", kind)).data ?? []);
check("follow request creates a notification", (await notes(amy, "follow_request")).length === 0 && (await notes(bo, "follow_accepted")).length === 1);
check("follower can high five a photo", !(await bo.c.from("high_fives").insert({ post_id: p1.data.id })).error);
const hf = await notes(amy, "high_five");
check("owner gets a high five notification", hf.length === 1 && hf[0].actor_id === bo.id);
check("others cannot read your notifications", (await bo.c.from("notifications").select("id").eq("user_id", amy.id)).data?.length === 0);
check("stranger cannot high five a private photo", !!(await cy.c.from("high_fives").insert({ post_id: p1.data.id })).error);
check("cannot high five your own photo", !!(await amy.c.from("high_fives").insert({ post_id: p1.data.id })).error);
check("stranger cannot see high fives on a private photo", ((await cy.c.from("high_fives").select("*").eq("post_id", p1.data.id)).data ?? []).length === 0);
check("can mark notifications read", !(await amy.c.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", hf[0].id)).error);
check("cannot rewrite a notification", !!(await amy.c.from("notifications").update({ actor_id: amy.id }).eq("id", hf[0].id)).error);
await bo.c.from("high_fives").delete().eq("post_id", p1.data.id);
check("taking back a high five removes the notification", (await notes(amy, "high_five")).length === 0);

// --- Comments
check("follower can comment", !(await bo.c.from("comments").insert({ post_id: p1.data.id, body: "Nice run!" })).error);
check("owner gets a comment notification", (await notes(amy, "comment"))[0]?.preview === "Nice run!");
check("stranger cannot comment on a private photo", !!(await cy.c.from("comments").insert({ post_id: p1.data.id, body: "hi" })).error);
check("stranger cannot read comments on a private photo", ((await cy.c.from("comments").select("*").eq("post_id", p1.data.id)).data ?? []).length === 0);
check("empty comment refused", !!(await bo.c.from("comments").insert({ post_id: p1.data.id, body: "   " })).error);
const cm = (await amy.c.from("comments").select("id").eq("post_id", p1.data.id)).data?.[0];
check("photo owner can delete a comment on their photo", ((await amy.c.from("comments").delete().eq("id", cm.id).select()).data ?? []).length === 1);

// --- Profile stats
const st = (await bo.c.rpc("profile_stats", { target: amy.id })).data?.[0];
check("follower sees totals only", st && st.total_photos >= 1 && "longest_streak" in st);
check("stranger gets no stats for a private account", ((await cy.c.rpc("profile_stats", { target: amy.id })).data ?? []).length === 0);

// --- Group challenges
const { data: ch } = await amy.c.from("challenges").insert({ name: "December run club", total_days: 7, start_date: sql(`select current_date`) }).select().single();
check("challenge created with invite code", !!ch?.invite_code);
const { data: own } = await amy.c.from("series").insert({ name: "x", total_days: 99, timezone: "UTC", challenge_id: ch.id }).select().single();
check("creator's series copies the challenge settings", own?.name === "December run club" && own?.total_days === 7);
check("cannot add yourself to a challenge without the link flow", !!(await cy.c.from("series").insert({ name: "x", total_days: 7, timezone: "UTC", challenge_id: ch.id })).error);
check("stranger can't see the challenge before joining", ((await cy.c.from("challenges").select("id").eq("id", ch.id)).data ?? []).length === 0);
check("invite preview works", (await cy.c.rpc("challenge_preview", { code: ch.invite_code })).data?.[0]?.name === "December run club");
const j = await cy.c.rpc("join_challenge", { code: ch.invite_code, tz: "UTC", remind: "07:00", why: "" });
check("joining by code creates your series", !!j.data && !j.error);
check("joining twice returns the same series", (await cy.c.rpc("join_challenge", { code: ch.invite_code, tz: "UTC", remind: "07:00", why: "" })).data === j.data);
check("member sees other members' challenge series", await seenBy(cy, own.id));
check("member sees challenge photos", (await post(amy, own.id)).data && (await postsSeenBy(cy, own.id)) === 1);
check("member still can't see the creator's other private series", !(await seenBy(cy, s1.id)));
check("creator notified when someone joins", (await notes(amy, "challenge_join")).length === 1);
check("bad invite code refused", !!(await cy.c.rpc("join_challenge", { code: "nope", tz: "UTC", remind: "07:00", why: "" })).error);

// --- Public account: visible to signed-in users
const { data: bs } = await bo.c.from("series").insert({ name: "Walk", total_days: 14, timezone: "UTC" }).select().single();
check("public account's current series visible to signed-in users", await seenBy(cy, bs.id));
check("following a public account is accepted at once", (await cy.c.from("follows").insert({ follower_id: cy.id, followee_id: bo.id }).select("status").single()).data?.status === "accepted");

// --- Grace day and ending early
const { data: g } = await amy.c.from("series").insert({ name: "Stretch", total_days: 7, timezone: "UTC" }).select().single();
sql(`update series set start_date = start_date - 1 where id = '${g.id}'`); // missed yesterday
const gp = await post(amy, g.id);
check("one missed day uses the grace day, posting still works", gp.data?.day_number === 1);
sql(`update series set start_date = start_date - 2 where id = '${g.id}'`); // now 2 missed
await amy.c.rpc("sync_my_series");
check("two missed days ends the series early", (await amy.c.from("series").select("status").eq("id", g.id).single()).data?.status === "ended_early");
check("ended-early series hidden from followers", !(await seenBy(bo, g.id)));
check("cannot post to an ended series", !!(await post(amy, g.id)).error);

// --- Scheduled start date
const tomorrow = sql(`select (now() at time zone 'UTC')::date + 1`);
const { data: sc } = await amy.c.from("series").insert({ name: "Later", total_days: 7, timezone: "UTC", start_date: tomorrow }).select().single();
check("series can be scheduled to start tomorrow", sc?.start_date === tomorrow);
check("cannot post before the start date", !!(await post(amy, sc.id)).error);
await amy.c.rpc("sync_my_series");
check("scheduled series isn't ended for days before it starts", (await amy.c.from("series").select("status").eq("id", sc.id).single()).data?.status === "active");
const { data: far } = await amy.c.from("series").insert({ name: "Far", total_days: 7, timezone: "UTC", start_date: "2099-01-01" }).select().single();
check("start date more than 30 days ahead falls back to today", far?.start_date === sql(`select (now() at time zone 'UTC')::date`));
const { data: past } = await amy.c.from("series").insert({ name: "Past", total_days: 7, timezone: "UTC", start_date: "2020-01-01" }).select().single();
check("start date in the past falls back to today", past?.start_date === sql(`select (now() at time zone 'UTC')::date`));
sql(`update series set start_date = start_date - 1 where id = '${sc.id}'`); // now starts today
check("posting works once the start date arrives", (await post(amy, sc.id)).data?.day_number === 1);

// --- Weekly series
const today = sql(`select (now() at time zone 'UTC')::date`);
const backfill = (sid, uid, offsets) =>
  sql(`set session_replication_role = replica; ` +
    offsets.map((o, i) => `insert into posts (series_id, user_id, day_number, local_date, photo_path) values ('${sid}', '${uid}', ${i + 1}, date '${today}' - ${o}, '${uid}/${sid}/b${i}.jpg');`).join(" ") +
    ` set session_replication_role = origin;`);
check("weekly series needs 1 to 6 times a week", !!(await amy.c.from("series").insert({ name: "W", total_days: 9, frequency: "weekly", per_week: 9, timezone: "UTC" }).select().single()).error);
const { data: dly } = await amy.c.from("series").insert({ name: "D", total_days: 7, per_week: 3, timezone: "UTC" }).select().single();
check("daily series ignores times a week", dly?.frequency === "daily" && dly?.per_week === 7);
const { data: wk } = await amy.c.from("series").insert({ name: "Gym", total_days: 6, frequency: "weekly", per_week: 3, timezone: "UTC" }).select().single();
check("weekly series created", wk?.frequency === "weekly" && wk?.per_week === 3);
check("first weekly photo posts", (await post(amy, wk.id)).data?.day_number === 1);
const { data: wk2 } = await amy.c.from("series").insert({ name: "Gym2", total_days: 6, frequency: "weekly", per_week: 3, timezone: "UTC" }).select().single();
sql(`update series set start_date = date '${today}' - 3 where id = '${wk2.id}'`);
backfill(wk2.id, amy.id, [3, 2, 1]);
const capped = await post(amy, wk2.id);
check("cannot post more than the weekly target in one week", !!capped.error && /this week/.test(capped.error.message));
const { data: wk3 } = await amy.c.from("series").insert({ name: "Gym3", total_days: 6, frequency: "weekly", per_week: 3, timezone: "UTC" }).select().single();
sql(`update series set start_date = date '${today}' - 14 where id = '${wk3.id}'`);
backfill(wk3.id, amy.id, [14, 13, 12]);
check("one short week uses the grace week, posting still works", (await post(amy, wk3.id)).data?.day_number === 4);
sql(`update series set start_date = start_date - 7 where id = '${wk3.id}'`);
await amy.c.rpc("sync_my_series");
check("a second short week ends a weekly series early", (await amy.c.from("series").select("status").eq("id", wk3.id).single()).data?.status === "ended_early");
check("cannot change times a week later", !!(await amy.c.from("series").update({ per_week: 1 }).eq("id", wk.id).select()).error);

// --- Completion, congratulations and past series
const { data: c1 } = await amy.c.from("series").insert({ name: "Gym", total_days: 1, timezone: "UTC" }).select().single();
const cp = await post(amy, c1.id);
check("last photo completes the series", (await amy.c.from("series").select("status").eq("id", c1.id).single()).data?.status === "completed");
check("follower sees a just-finished series", await seenBy(bo, c1.id));
check("follower cannot congratulate an active series", !!(await bo.c.from("congrats").insert({ series_id: s1.id })).error);
check("follower can congratulate a finished series", !(await bo.c.from("congrats").insert({ series_id: c1.id })).error);
check("owner gets a congratulations notification", (await notes(amy, "congrats")).length === 1);
check("stranger cannot congratulate", !!(await cy.c.from("congrats").insert({ series_id: c1.id })).error);
check("cannot congratulate yourself", !!(await amy.c.from("congrats").insert({ series_id: c1.id })).error);
check("owner sees the congratulations", ((await amy.c.from("congrats").select("user_id").eq("series_id", c1.id)).data ?? []).length === 1);

sql(`update series set completed_at = now() - interval '8 days' where id = '${c1.id}'`);
check("past series hidden from followers", !(await seenBy(bo, c1.id)));
check("past series posts hidden from followers", (await postsSeenBy(bo, c1.id)) === 0);
check("past series photo link refused to followers", !(await photoSeenBy(bo, cp.path)));
check("owner still sees own past series", await seenBy(amy, c1.id));
check("owner still gets own past photo", await photoSeenBy(amy, cp.path));

// --- Safety: blocking, reports, rate limits, function permissions
resetRates();
check("anon cannot call visibility helpers", !!(await anon.rpc("can_view_user", { target: amy.id })).error);
check("signed-in user cannot call server-only reminders", !!(await bo.c.rpc("reminders_due")).error);
check("signed-in user cannot call rate check directly", !!(await bo.c.rpc("check_rate", { what: "x", max_count: 1, per: "1 hour" })).error);
check("anon can still check usernames", (await anon.rpc("username_available", { name: "nobody_" + run })).data === true);

// bo comments and high fives on amy's photo, then amy blocks bo
check("follower can comment before a block", !(await bo.c.from("comments").insert({ post_id: p1.data.id, body: "go amy" })).error);
await bo.c.from("high_fives").insert({ post_id: p1.data.id });
check("blocks table cannot be written directly", !!(await amy.c.from("blocks").insert({ blocked_id: bo.id })).error);
check("block works", !(await amy.c.rpc("block_user", { target: bo.id })).error);
check("block removes the follow", sql(`select count(*) from follows where (follower_id='${bo.id}' and followee_id='${amy.id}') or (follower_id='${amy.id}' and followee_id='${bo.id}')`) === "0");
check("block removes their comments on my photos", sql(`select count(*) from comments where post_id='${p1.data.id}' and user_id='${bo.id}'`) === "0");
check("block removes their high fives", sql(`select count(*) from high_fives where post_id='${p1.data.id}' and user_id='${bo.id}'`) === "0");
check("block removes notifications from them", sql(`select count(*) from notifications where user_id='${amy.id}' and actor_id='${bo.id}'`) === "0");
check("blocked person can't see my profile", ((await bo.c.from("profiles").select("id").eq("id", amy.id)).data ?? []).length === 0);
check("I can still see who I blocked", ((await amy.c.from("profiles").select("id").eq("id", bo.id)).data ?? []).length === 1);
check("blocked person can't follow me", !!(await bo.c.from("follows").insert({ followee_id: amy.id })).error);
check("blocked person can't see my series", !(await seenBy(bo, s1.id)));
check("blocked person can't comment", !!(await bo.c.from("comments").insert({ post_id: p1.data.id, body: "hey" })).error);
check("blocked person can't high five", !!(await bo.c.from("high_fives").insert({ post_id: p1.data.id })).error);
check("blocked person can't see my profile stats", ((await bo.c.rpc("profile_stats", { target: amy.id })).data ?? []).length === 0);
const { data: bch } = await amy.c.from("challenges").insert({ name: "Block test", total_days: 5, start_date: today }).select().single();
const { data: bser } = await amy.c.from("series").insert({ name: "x", total_days: 5, timezone: "UTC", challenge_id: bch.id }).select().single();
const bp = await post(amy, bser.id);
const bcode = sql(`select invite_code from challenges where id='${bch.id}'`);
check("blocked person can't preview my group", ((await bo.c.rpc("challenge_preview", { code: bcode })).data ?? []).length === 0);
check("blocked person can't join my group", !!(await bo.c.rpc("join_challenge", { code: bcode, tz: "UTC", remind: "07:00", why: "" })).error);
check("someone else can still join", !(await cy.c.rpc("join_challenge", { code: bcode, tz: "UTC", remind: "07:00", why: "" })).error);
check("unblock works", !(await amy.c.rpc("unblock_user", { target: bo.id })).error);
check("after unblocking, profile visible again", ((await bo.c.from("profiles").select("id").eq("id", amy.id)).data ?? []).length === 1);

// Reports
resetRates();
const { data: com } = await cy.c.from("comments").insert({ post_id: bp.data.id, body: "rude words" }).select().single();
check("can report a comment you can see", !(await amy.c.from("reports").insert({ comment_id: com.id, reason: "harassment" })).error);
check("report keeps a copy of the comment", sql(`select comment_text from reports where comment_id='${com.id}'`) === "rude words");
check("can't report a photo you can't see", !!(await cy.c.from("reports").insert({ post_id: cp.data.id, reason: "spam" })).error);
check("can't report your own photo", !!(await amy.c.from("reports").insert({ post_id: bp.data.id, reason: "spam" })).error);
check("reports aren't readable by others", ((await cy.c.from("reports").select("id")).data ?? []).length === 0);
check("review list isn't reachable from the app", !!(await amy.c.from("report_queue").select("*")).error);
await amy.c.from("comments").delete().eq("id", com.id);
check("deleting a comment removes its notification", sql(`select count(*) from notifications where kind='comment' and actor_id='${cy.id}' and preview='rude words'`) === "0");
check("report survives the comment being deleted", sql(`select comment_text from reports where reported_user_id='${cy.id}'`) === "rude words");

// Rate limits
resetRates();
let limited = false;
for (let i = 0; i < 16 && !limited; i++) {
  const r = await cy.c.from("comments").insert({ post_id: bp.data.id, body: "spam " + i });
  if (r.error && /a lot/.test(r.error.message)) limited = i === 15;
}
check("16th comment in 5 minutes is refused", limited);
check("bad push address refused", !!(await cy.c.from("push_subscriptions").insert({ endpoint: "http://169.254.169.254/x", p256dh: "a", auth: "b" })).error);

// --- Stats on photos and Strava
resetRates();
const { data: rs } = await amy.c.from("series").insert({ name: "Run stats " + run, total_days: 10, reminder_time: "07:00", timezone: "UTC", activity: "run" }).select().single();
check("series can be a running series", rs?.activity === "run");
check("a gym series can't use Strava", !!(await amy.c.from("series").insert({ name: "Gym", total_days: 5, reminder_time: "07:00", timezone: "UTC", use_strava: true })).error);
check("a reading series can't use Strava", !!(await amy.c.from("series").insert({ name: "Read", total_days: 5, reminder_time: "07:00", timezone: "UTC", activity: "read", use_strava: true })).error);
check("unknown kind of series refused", !!(await amy.c.from("series").insert({ name: "X", total_days: 5, reminder_time: "07:00", timezone: "UTC", activity: "yoga" })).error);
check("can switch Strava on later", !(await amy.c.from("series").update({ use_strava: true }).eq("id", rs.id)).error);
resetRates();
const rpPath = `${amy.id}/${rs.id}/${crypto.randomUUID()}.jpg`;
await amy.c.storage.from("photos").upload(rpPath, jpeg, { contentType: "image/jpeg" });
const rp = await amy.c.from("posts").insert({ series_id: rs.id, photo_path: rpPath, caption: "run", stat_value: 5.2, stat_seconds: 1860 }).select().single();
// Blocking earlier removed the follow; follow again.
resetRates();
await bo.c.from("follows").insert({ follower_id: bo.id, followee_id: amy.id });
await amy.c.from("follows").update({ status: "accepted" }).eq("follower_id", bo.id).eq("followee_id", amy.id);
check("post with typed-in stats", !rp.error && Number(rp.data.stat_value) === 5.2);
check("silly distance refused", !!(await amy.c.from("posts").update({ stat_value: -3 }).eq("id", rp.data.id)).error);
check("owner can fix stats later", !(await amy.c.from("posts").update({ stat_value: 5.4 }).eq("id", rp.data.id)).error);
check("friend sees typed-in stats", Number((await bo.c.from("posts").select("stat_value").eq("id", rp.data.id).single()).data?.stat_value) === 5.4);
check("friend can't change my stats", ((await bo.c.from("posts").update({ stat_value: 99 }).eq("id", rp.data.id).select()).data ?? []).length === 0);
sql(`insert into strava_accounts (user_id, athlete_id, athlete_name) values ('${amy.id}', ${Date.now()}, 'Amy S.')`);
sql(`insert into strava_tokens (user_id, access_token, refresh_token, expires_at) values ('${amy.id}', 'secret-a', 'secret-r', now())`);
sql(`insert into post_runs (post_id, user_id, activity_id, distance_m, moving_s) values ('${rp.data.id}', '${amy.id}', 1, 5234, 1864)`);
check("I can see my Strava connection", ((await amy.c.from("strava_accounts").select("*")).data ?? []).length === 1);
check("others can't see my Strava connection", ((await bo.c.from("strava_accounts").select("*").eq("user_id", amy.id)).data ?? []).length === 0);
check("Strava tokens unreadable even by their owner", !!(await amy.c.from("strava_tokens").select("*")).error || ((await amy.c.from("strava_tokens").select("*")).data ?? []).length === 0);
check("I see my own Strava run", ((await amy.c.from("post_runs").select("*").eq("post_id", rp.data.id)).data ?? []).length === 1);
check("friend can't see my Strava run", ((await bo.c.from("post_runs").select("*").eq("post_id", rp.data.id)).data ?? []).length === 0);
check("app can't write Strava runs directly", !!(await amy.c.from("post_runs").insert({ post_id: rp.data.id, user_id: amy.id, activity_id: 2 })).error);
check("app can't fake a Strava connection", !!(await bo.c.from("strava_accounts").insert({ user_id: bo.id, athlete_id: 42 })).error);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
