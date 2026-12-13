"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { joinChallenge, previewChallenge, rememberNext, type ChallengePreview } from "@/lib/challenges";
import { localTimeZone, shortDate, startsLabel, todayIn } from "@/lib/dates";
import { Button, ButtonLink, ErrorText, Field, Header, Spinner } from "@/components/ui";

export default function JoinPage() {
  const { ready, session } = useAuth();
  if (!ready) return <Spinner />;
  return <JoinRoute signedIn={!!session} />;
}

// Reads the URL only after auth has loaded, so the page shell can prerender.
function JoinRoute({ signedIn }: { signedIn: boolean }) {
  const { code } = useParams<{ code: string }>();
  return signedIn ? <Join code={code} /> : <SignedOut code={code} />;
}

function SignedOut({ code }: { code: string }) {
  useEffect(() => rememberNext(`/join/${code}`), [code]);
  return (
    <main className="safe-bottom flex flex-1 flex-col px-5">
      <Header title="Tickbox" back="/" />
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="text-5xl">💪</div>
        <h1 className="mt-4 text-2xl font-bold">You&apos;re invited to a challenge</h1>
        <p className="mt-2 max-w-64 text-sm text-muted">Create an account or log in to see it and join. You&apos;ll come straight back here.</p>
      </div>
      <div className="space-y-3 pb-4">
        <ButtonLink href="/signup">Create account</ButtonLink>
        <ButtonLink href="/login" variant="outline">
          Log in
        </ButtonLink>
      </div>
    </main>
  );
}

function Join({ code }: { code: string }) {
  const router = useRouter();
  const [c, setC] = useState<ChallengePreview | null | undefined>(undefined);
  const [time, setTime] = useState("07:00");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    previewChallenge(code).then((p) => live && setC(p));
    return () => {
      live = false;
    };
  }, [code]);

  if (c === undefined) return <Spinner />;
  if (c === null)
    return (
      <main>
        <Header title="Invite not found" back="/" />
        <p className="px-5 text-muted">This invite link isn&apos;t valid any more. Ask your friend to send it again.</p>
      </main>
    );

  const today = todayIn(localTimeZone());
  const schedule =
    c.frequency === "weekly"
      ? `${c.per_week}× a week for ${Math.ceil(c.total_days / c.per_week)} weeks`
      : `Every day for ${c.total_days} days`;
  const when = c.start_date > today ? startsLabel(c.start_date, today) : `Started ${shortDate(c.start_date)}`;

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await joinChallenge(code, localTimeZone(), time, reason.trim());
      router.replace(`/challenge/${c!.id}`);
    } catch (err) {
      setError((err as Error).message || "Couldn't join. Try again.");
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Join challenge" back="/" />
      <form onSubmit={join} className="safe-bottom flex flex-1 flex-col gap-6 px-5">
        <div className="rounded-3xl border border-line bg-card p-5 text-center">
          <div className="text-4xl">💪</div>
          <h1 className="mt-3 text-2xl font-bold">{c.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {schedule} · {when}
          </p>
          <p className="mt-3 text-sm">
            Started by <b>{c.creator}</b> · {c.members} {c.members === 1 ? "person" : "people"} in
          </p>
        </div>

        {c.joined ? (
          <ButtonLink href={`/challenge/${c.id}`}>You&apos;re in. See the challenge</ButtonLink>
        ) : (
          <>
            <Field label="Your reminder time" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
            <Field
              label="Your reason"
              placeholder="Why are you doing this?"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              hint="Shows on your daily notification."
            />
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy} className="mt-auto mb-2">
              {busy ? "Joining…" : "Join challenge"}
            </Button>
          </>
        )}
      </form>
    </main>
  );
}
