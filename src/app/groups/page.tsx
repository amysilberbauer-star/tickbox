"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { fetchMyChallenges } from "@/lib/challenges";
import { scheduleLabel, seriesProgress } from "@/lib/progress";
import { startsLabel } from "@/lib/dates";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar, ButtonLink, Header, Icon, Spinner, cx } from "@/components/ui";

export default function ChallengesPage() {
  return (
    <RequireAuth>
      <Challenges />
    </RequireAuth>
  );
}

type List = Awaited<ReturnType<typeof fetchMyChallenges>>;

function Challenges() {
  const { session } = useAuth();
  const me = session!.user.id;
  const [list, setList] = useState<List | null>(null);

  useEffect(() => {
    let live = true;
    fetchMyChallenges(me).then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [me]);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Groups" back="/" />
      <div className="flex-1 space-y-3 px-5 pb-10">
        <ButtonLink href="/new#group">
          <Icon.Plus /> Start a group challenge
        </ButtonLink>
        <p className="pb-2 text-center text-xs text-muted">Got an invite? Open the link a friend sent you to join.</p>

        {list === null ? (
          <Spinner />
        ) : list.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line p-8 text-center">
            <div className="text-4xl">💪</div>
            <h2 className="mt-3 text-lg font-bold">No groups yet</h2>
            <p className="mt-1 text-sm text-muted">
              Start one and share the link. Everyone posts their own photos and you see each other&apos;s progress side by side.
            </p>
          </div>
        ) : (
          list.map(({ challenge, members, my }) => {
            const rows = members
              .map((m) => ({ ...m, p: seriesProgress(m.series, m.posts) }))
              .sort((a, b) => b.p.done - a.p.done);
            const mine = rows.find((r) => r.series.id === my.id);
            const p = mine?.p ?? seriesProgress(my, []);
            const active = my.status === "active";
            const status = !active
              ? my.status === "completed"
                ? "Finished 🎉"
                : "Ended early"
              : p.upcoming
                ? startsLabel(my.start_date, p.today)
                : p.postedToday
                  ? "Posted today ✓"
                  : "Not posted yet today";
            return (
              <Link
                key={challenge.id}
                href={`/challenge/${challenge.id}`}
                className={cx("block rounded-2xl border bg-card p-4", active ? "border-line" : "border-line opacity-70")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold">{challenge.name}</div>
                    <div className="text-xs text-muted">
                      {scheduleLabel(challenge)} · {rows.length} {rows.length === 1 ? "person" : "people"}
                    </div>
                  </div>
                  <div className="flex shrink-0 -space-x-2">
                    {rows.slice(0, 4).map((r) => (
                      <span key={r.series.id} className="rounded-full ring-2 ring-card">
                        <Avatar name={r.owner.display_name} size={28} />
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  {rows.slice(0, 3).map((r) => (
                    <div key={r.series.id} className="flex items-center gap-2 text-xs">
                      <span className={cx("w-16 truncate", r.owner.id === me ? "font-semibold text-white" : "text-muted")}>
                        {r.owner.id === me ? "You" : r.owner.display_name.split(" ")[0]}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((r.p.done / r.p.total) * 100)}%` }} />
                      </div>
                      <span className="w-9 text-right font-semibold text-accent">
                        {r.p.done}/{r.p.total}
                      </span>
                    </div>
                  ))}
                  {rows.length > 3 && <div className="text-xs text-muted">+{rows.length - 3} more</div>}
                </div>
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span className="text-muted">{status}</span>
                  <span className="flex items-center font-medium text-accent">
                    Open <Icon.Chevron />
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </main>
  );
}
