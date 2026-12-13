# Tickbox

Pick a series. Take one photo a day. Tick it off.

Tickbox is an installable web app (PWA) built with Next.js and Supabase, ready to host on Vercel and to wrap as an iOS/Android app later with Capacitor.

## What's in stage 1

- Accounts that stay signed in (email and password), private or public profile
- Start a series: name, number of days, reminder time, reason, evening nudge
- In-app camera only, with the date stamped onto each photo
- One photo and caption per day; day grid, progress, streak and 1 grace day
- Miss a second day and the series moves to "Ended early"
- Celebration screen with a shareable collage, and Past series

## Privacy rules (enforced in the database)

All in `supabase/migrations/`:

- Photos are in a private storage bucket. Links are only handed out when the rules allow.
- A private account's current series are visible only to approved followers. A public account's are visible to signed-in users.
- A finished series stays visible to followers for 7 days so they can congratulate. After that it is a past series and only the owner can see it. Series that ended early are never shown to others.
- Dates, day numbers, completion and ending early are set by the database, not the app, so they can't be faked.

`node scripts/test-privacy.mjs` checks all of this against a local Supabase.

## Run it locally

```bash
npm install
npx supabase start          # needs Docker; prints local keys
cp .env.example .env.local  # use the local URL and publishable key
npm run dev
```

## Put it online

1. Create a free project at supabase.com. In the SQL editor, run the file in `supabase/migrations/` (or `npx supabase link` then `npx supabase db push`).
2. In Supabase, Authentication > URL Configuration: set the Site URL to your Vercel address.
3. Push this folder to GitHub and import it at vercel.com. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase: Project Settings > API) as environment variables.

## Phone notifications (stage 3)

Reminders and alerts are sent by `src/app/api/cron/route.ts`, which a Supabase
scheduled job calls every 5 minutes.

1. Run the migrations in `supabase/migrations/` in order.
2. In Vercel, add these environment variables, then redeploy:
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: make a pair with `npx web-push generate-vapid-keys`
   - `CRON_SECRET`: any long random string
   - `SUPABASE_SECRET_KEY`: Supabase > Project Settings > API Keys > secret key (also used to delete accounts)
3. Paste `supabase/cron.example.sql` into the Supabase SQL Editor with your app address and `CRON_SECRET` filled in, and run it.

On iPhone, notifications only work once Tickbox is added to the Home Screen and opened from there.
