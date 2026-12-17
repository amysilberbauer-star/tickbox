"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { fetchChallenge, inviteUrl } from "@/lib/challenges";
import { buildGroupCollage } from "@/lib/collage";
import { CollagePreview } from "@/components/CollagePreview";
import { shortDate, startsLabel } from "@/lib/dates";
import { usePhotoUrls } from "@/lib/photos";
import { scheduleLabel, seriesProgress } from "@/lib/progress";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar, ButtonLink, Card, Header, Icon, Spinner, cx } from "@/components/ui";

export default function ChallengePage() {
  return (
    <RequireAuth>
      <ChallengeDetail />
    </RequireAuth>
  );
}

type Data = NonNullable<Awaited<ReturnType<typeof fetchChallenge>>>;

function ChallengeDetail() {
  const { id } = useParams<{ id: string }>();
  const { session } = useAuth();
  const me = session?.user.id;
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [copied, setCopied] = useState("");
  const [preview, setPreview] = useState(false);
  const latestPaths = (data?.members ?? []).map((m) => m.posts[m.posts.length - 1]?.photo_path).filter(Boolean) as string[];
  const urls = usePhotoUrls(latestPaths);

  useEffect(() => {
    let live = true;
    fetchChallenge(id).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [id]);

  if (data === undefined) return <Spinner />;
  if (data === null)
    return (
      <main>
        <Header title="Challenge not found" back="/" />
        <p className="px-5 text-muted">This challenge doesn&apos;t exist or you&apos;re not in it.</p>
      </main>
    );

  const { challenge, members } = data;
  const rows = members
    .map((m) => ({ ...m, p: seriesProgress(m.series, m.posts) }))
    .sort((a, b) => b.p.done - a.p.done || (a.owner.id === me ? -1 : b.owner.id === me ? 1 : 0));
  const mine = rows.find((r) => r.owner.id === me && r.series.status === "active");
  const today = rows[0]?.p.today;

  const finished = rows.some((r) => r.series.status === "completed");
  const makeCollage = () =>
    buildGroupCollage(
      challenge.name,
      `${scheduleLabel(challenge)} · ${rows.length} ${rows.length === 1 ? "person" : "people"}`,
      rows.map((r) => ({ name: r.owner.display_name, done: r.p.done, total: r.p.total, posts: r.posts })),
    );

  async function share() {
    const url = inviteUrl(challenge.invite_code);
    const text = `Join my "${challenge.name}" challenge on Tickbox. One photo a day, side by side.`;
    try {
      if (navigator.share) await navigator.share({ title: challenge.name, text, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("Link copied");
      }
    } catch {
      /* share sheet closed */
    }
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title={challenge.name} back="/" />
      <div className="flex-1 space-y-5 px-5 pb-12">
        <div className="text-sm text-muted">
          Group challenge · {scheduleLabel(challenge)}
          {today && challenge.start_date > today ? ` · ${startsLabel(challenge.start_date, today)}` : ` · from ${shortDate(challenge.start_date)}`}
        </div>

        <Card className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">Invite friends</div>
            <div className="text-xs text-muted">Anyone with the link can join and see this challenge&apos;s progress.</div>
          </div>
          <button onClick={share} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-black">
            <Icon.Share /> {copied || "Share link"}
          </button>
        </Card>

        <section>
          <h2 className="mb-2 text-[13px] font-medium text-muted">
            {rows.length} {rows.length === 1 ? "person" : "people"} taking part
          </h2>
          <div className="space-y-2.5">
            {rows.map((r, i) => {
              const latest = r.posts[r.posts.length - 1];
              const pct = Math.round((r.p.done / r.p.total) * 100);
              const isMe = r.owner.id === me;
              const status =
                r.series.status === "completed"
                  ? "Finished 🎉"
                  : r.series.status === "ended_early"
                    ? "Ended early"
                    : r.p.upcoming
                      ? "Not started"
                      : r.p.postedToday
                        ? "Posted today ✓"
                        : r.p.weekly && r.p.weekDone
                          ? "Week done ✓"
                          : "Not posted yet today";
              return (
                <Link
                  key={r.series.id}
                  href={`/series/${r.series.id}`}
                  className={cx(
                    "flex items-center gap-3 rounded-2xl border bg-card p-3",
                    isMe ? "border-accent/60" : "border-line",
                  )}
                >
                  <span className="w-5 shrink-0 text-center text-sm font-bold text-muted">{i + 1}</span>
                  <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-card-2">
                    {latest && urls[latest.photo_path] ? (
                      <img src={urls[latest.photo_path]} alt="" className="absolute inset-0 h-full w-full object-cover" />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <Avatar name={r.owner.display_name} size={28} />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[15px] font-semibold">{isMe ? "You" : r.owner.display_name}</span>
                      <span className="shrink-0 text-sm font-semibold text-accent">
                        {r.p.done}/{r.p.total}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-card-2">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between gap-2 text-xs text-muted">
                      <span className="truncate">{status}</span>
                      {r.p.streak > 1 && (
                        <span className="shrink-0">
                          {r.p.streak} {r.p.weekly ? "week" : "day"} streak
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {finished && (
          <div>
            <button
              onClick={() => setPreview(true)}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-black disabled:opacity-50"
            >
              <Icon.Share /> Share group collage
            </button>
          </div>
        )}

        {mine && mine.p.canPost && (
          <ButtonLink href={`/series/${mine.series.id}/post`}>{mine.p.weekly ? "Post today's photo" : `Post Day ${mine.p.done + 1} photo`}</ButtonLink>
        )}
        <p className="text-xs text-muted">
          Everyone has their own series with the same goal and dates. Same rules as always: one photo a day and 1 grace{" "}
          {challenge.frequency === "weekly" ? "week" : "day"}.
        </p>
      </div>
      {preview && (
        <CollagePreview
          build={makeCollage}
          name={challenge.name}
          text={`Our "${challenge.name}" challenge on Tickbox`}
          onClose={() => setPreview(false)}
        />
      )}
    </main>
  );
}
