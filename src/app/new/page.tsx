"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { KindSelect, StravaToggle, guessActivity } from "@/components/SeriesKind";
import type { Activity } from "@/lib/types";
import { addDays, localTimeZone, startsLabel, todayIn } from "@/lib/dates";
import { RequireAuth } from "@/components/RequireAuth";
import { Button, ErrorText, Field, Header, Icon, Label, Toggle, cx } from "@/components/ui";

type Quick = { label: string; name: string; weekly: boolean; days?: number; perWeek?: number; weeks?: number; activity?: Activity };
const QUICK: Quick[] = [
  { label: "Run · 7d", name: "Run series", weekly: false, days: 7, activity: "run" },
  { label: "Daily reading · 30d", name: "Daily reading", weekly: false, days: 30, activity: "read" },
  { label: "Gym · 3× a week", name: "Gym series", weekly: true, perWeek: 3, weeks: 4 },
  { label: "Walk · 14d", name: "Walk series", weekly: false, days: 14, activity: "walk" },
  { label: "Stretch · 21d", name: "Stretch series", weekly: false, days: 21 },
];
const PRESETS = [7, 14, 21, 30];
const WEEK_PRESETS = [4, 6, 8, 12];

export default function NewSeriesPage() {
  return (
    <RequireAuth>
      <NewSeries />
    </RequireAuth>
  );
}

function NewSeries() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [days, setDays] = useState(7);
  const [weekly, setWeekly] = useState(false);
  const [perWeek, setPerWeek] = useState(3);
  const [weeks, setWeeks] = useState(4);
  const [time, setTime] = useState("06:30");
  const [reason, setReason] = useState("");
  const [nudge, setNudge] = useState(true);
  const [today] = useState(() => todayIn(localTimeZone()));
  const tomorrow = addDays(today, 1);
  const [startChoice, setStartChoice] = useState<"today" | "tomorrow" | "pick">("today");
  const [pickDate, setPickDate] = useState(() => addDays(todayIn(localTimeZone()), 2));
  const startDate = startChoice === "today" ? today : startChoice === "tomorrow" ? tomorrow : pickDate;
  const [group, setGroup] = useState(false);
  const { session } = useAuth();
  // Stats on photos come from the kind of series, worked out from the name
  // (or the quick-start chip). It can be changed later on the series page.
  // Chosen by hand (or by a quick-start chip) for a given name; otherwise guessed.
  const [chosenKind, setChosenKind] = useState<{ name: string; activity: Activity | null } | null>(null);
  const activity: Activity | null = chosenKind && chosenKind.name === name ? chosenKind.activity : guessActivity(name);
  const [useStrava, setUseStrava] = useState(false);
  const onName = (v: string) => setName(v);
  useEffect(() => {
    // Opened from "Start a group challenge": /new#group
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === "#group") setGroup(true);
  }, []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const setDaysSafe = (n: number) => setDays(Math.max(1, Math.min(365, n)));
  const setWeeksSafe = (n: number) => setWeeks(Math.max(1, Math.min(52, n)));
  const isQuick = (q: Quick) =>
    name === q.name && weekly === q.weekly && (q.weekly ? perWeek === q.perWeek && weeks === q.weeks : days === q.days);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    let challengeId: string | null = null;
    if (group) {
      const { data: c, error: cErr } = await supabase
        .from("challenges")
        .insert({
          name: name.trim(),
          total_days: weekly ? perWeek * weeks : days,
          frequency: weekly ? "weekly" : "daily",
          per_week: weekly ? perWeek : 7,
          start_date: startDate,
        })
        .select("id")
        .single();
      if (cErr) {
        setBusy(false);
        setError(cErr.message);
        return;
      }
      challengeId = c.id;
    }
    const { data, error } = await supabase
      .from("series")
      .insert({
        ...(challengeId ? { challenge_id: challengeId } : {}),
        name: name.trim(),
        total_days: weekly ? perWeek * weeks : days,
        frequency: weekly ? "weekly" : "daily",
        per_week: weekly ? perWeek : 7,
        reminder_time: time,
        reason: reason.trim(),
        evening_nudge: nudge,
        timezone: localTimeZone(),
        start_date: startDate,
        activity,
        use_strava: useStrava && !!activity && activity !== "read",
      })
      .select("id")
      .single();
    setBusy(false);
    if (error) setError(error.message);
    else router.replace(challengeId ? `/challenge/${challengeId}` : `/series/${data.id}`);
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title={group ? "Start a group challenge" : "Start a new series"} back="/" />
      <form onSubmit={submit} className="safe-bottom flex flex-1 flex-col gap-6 px-5">
        <div>
          <Label>Quick start</Label>
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
            {QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  setName(q.name);
                  setChosenKind(q.activity ? { name: q.name, activity: q.activity } : null);
                  setWeekly(q.weekly);
                  if (q.weekly) {
                    setPerWeek(q.perWeek!);
                    setWeeks(q.weeks!);
                  } else setDays(q.days!);
                }}
                className={cx(
                  "h-9 shrink-0 rounded-full border px-4 text-sm font-medium",
                  isQuick(q) ? "border-accent bg-accent text-black" : "border-line bg-card",
                )}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Name" placeholder="Run series" value={name} onChange={(e) => onName(e.target.value)} required maxLength={60} />

        <div>
          <Label>How often</Label>
          <div className="grid grid-cols-2 rounded-full bg-card p-1">
            {[
              [false, "Every day"],
              [true, "Times a week"],
            ].map(([w, text]) => (
              <button
                key={String(w)}
                type="button"
                onClick={() => setWeekly(w as boolean)}
                className={cx("h-9 rounded-full text-sm font-semibold", weekly === w ? "bg-accent text-black" : "text-muted")}
              >
                {text as string}
              </button>
            ))}
          </div>
        </div>

        {weekly ? (
          <>
            <div>
              <Label>Times a week</Label>
              <div className="grid grid-cols-6 gap-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPerWeek(n)}
                    className={cx("h-10 rounded-full border text-sm font-medium", perWeek === n ? "border-accent bg-accent text-black" : "border-line bg-card")}
                  >
                    {n}×
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>Weeks</Label>
              <Stepper value={weeks} unit={weeks === 1 ? "week" : "weeks"} label="Number of weeks" onChange={setWeeksSafe} />
              <Presets values={WEEK_PRESETS} value={weeks} onPick={setWeeks} />
              <div className="mt-2 text-xs text-muted">
                {perWeek * weeks} photos in total, on any {perWeek} {perWeek === 1 ? "day" : "days"} of each week.
              </div>
            </div>
          </>
        ) : (
          <div>
            <Label>Days</Label>
            <Stepper value={days} unit="days" label="Number of days" onChange={setDaysSafe} />
            <Presets values={PRESETS} value={days} onPick={setDays} />
          </div>
        )}

        <div>
          <Label>Start</Label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["today", "Today"],
                ["tomorrow", "Tomorrow"],
                ["pick", "Pick a date"],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStartChoice(key)}
                className={cx(
                  "h-10 rounded-full border text-sm font-medium",
                  startChoice === key ? "border-accent bg-accent text-black" : "border-line bg-card",
                )}
              >
                {text}
              </button>
            ))}
          </div>
          {startChoice === "pick" && (
            <input
              type="date"
              aria-label="Start date"
              value={pickDate}
              min={today}
              max={addDays(today, 30)}
              onChange={(e) => e.target.value && setPickDate(e.target.value)}
              className="mt-2 h-14 w-full rounded-2xl border border-line bg-card px-4 text-[15px] text-white outline-none focus:border-accent"
            />
          )}
          {startDate !== today && (
            <div className="mt-2 text-xs text-muted">{startsLabel(startDate, today)}. Your Day 1 photo is taken that day.</div>
          )}
        </div>

        <Field label="Reminder time" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />

        <Field
          label="Reason"
          placeholder="Why are you doing this?"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          hint="Shows on your daily notification."
        />

        <div className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
          <div className="flex-1">
            <div className="text-[15px] font-semibold">Evening nudge</div>
            <div className="text-xs text-muted">Remind me at 8 pm if I haven&apos;t posted</div>
          </div>
          <Toggle checked={nudge} onChange={setNudge} label="Evening nudge" />
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
          <div className="flex-1">
            <div className="text-[15px] font-semibold">Group challenge</div>
            <div className="text-xs text-muted">Invite friends with a link and see everyone&apos;s progress side by side</div>
          </div>
          <Toggle checked={group} onChange={setGroup} label="Group challenge" />
        </div>

        <KindSelect activity={activity} onChange={(a) => setChosenKind({ name, activity: a })} />
        <StravaToggle userId={session?.user.id} activity={activity} useStrava={useStrava} onUseStrava={setUseStrava} />

        <p className="text-xs text-muted">
          {weekly
            ? "One photo a day at most. You get 1 grace week: fall short one week and the series runs an extra week, fall short a second time and it ends early."
            : "One photo a day. You get 1 grace day: miss one day and the series carries on, miss a second and it ends early."}
        </p>

        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy || !name.trim()} className="mt-auto mb-2">
          {busy ? "Starting…" : group ? "Start challenge" : "Start series"}
        </Button>
      </form>
    </main>
  );
}

function Stepper({ value, unit, label, onChange }: { value: number; unit: string; label: string; onChange: (n: number) => void }) {
  return (
    <div className="flex h-16 items-center justify-between rounded-2xl border border-line bg-card px-2">
      <button type="button" aria-label="Fewer" onClick={() => onChange(value - 1)} className="flex h-11 w-11 items-center justify-center rounded-xl bg-card-2">
        <Icon.Minus />
      </button>
      <div className="flex items-baseline gap-1.5">
        <input
          aria-label={label}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 1)}
          className="w-14 bg-transparent text-right text-3xl font-bold outline-none"
        />
        <span className="text-sm text-muted">{unit}</span>
      </div>
      <button type="button" aria-label="More" onClick={() => onChange(value + 1)} className="flex h-11 w-11 items-center justify-center rounded-xl bg-card-2">
        <Icon.Plus />
      </button>
    </div>
  );
}

function Presets({ values, value, onPick }: { values: number[]; value: number; onPick: (n: number) => void }) {
  return (
    <div className="mt-2 grid grid-cols-4 gap-2">
      {values.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onPick(n)}
          className={cx("h-10 rounded-full border text-sm font-medium", value === n ? "border-accent bg-accent text-black" : "border-line bg-card")}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
