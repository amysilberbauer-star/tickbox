"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { approveRequest, declineRequest, fetchFollows, fetchProfiles } from "@/lib/social";
import type { Profile } from "@/lib/types";
import { PersonRow } from "@/components/PersonRow";
import { RequireAuth } from "@/components/RequireAuth";
import { Header, Spinner } from "@/components/ui";

export default function RequestsPage() {
  return (
    <RequireAuth>
      <Requests />
    </RequireAuth>
  );
}

function Requests() {
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [done, setDone] = useState<Record<string, "approved" | "declined">>({});

  useEffect(() => {
    if (!me) return;
    let live = true;
    (async () => {
      const { followers } = await fetchFollows(me);
      const ids = [...followers].filter(([, s]) => s === "pending").map(([id]) => id);
      const profiles = await fetchProfiles(ids);
      if (live) setPeople(ids.map((id) => profiles.get(id)).filter(Boolean) as Profile[]);
    })();
    return () => {
      live = false;
    };
  }, [me]);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Follow requests" back="/settings" />
      <div className="px-5">
        <p className="mb-3 text-sm text-muted">People you approve can see your current series. Your past series stay private.</p>
        {people === null ? (
          <Spinner />
        ) : people.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">No requests right now.</p>
        ) : (
          people.map((p) => (
            <PersonRow
              key={p.id}
              person={p}
              right={
                done[p.id] ? (
                  <span className="text-sm text-muted">{done[p.id] === "approved" ? "Approved" : "Declined"}</span>
                ) : (
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        await declineRequest(me, p.id);
                        setDone((d) => ({ ...d, [p.id]: "declined" }));
                      }}
                      className="h-9 rounded-full border border-line px-3 text-sm font-semibold"
                    >
                      Decline
                    </button>
                    <button
                      onClick={async () => {
                        await approveRequest(me, p.id);
                        setDone((d) => ({ ...d, [p.id]: "approved" }));
                      }}
                      className="h-9 rounded-full bg-accent px-3 text-sm font-semibold text-black"
                    >
                      Approve
                    </button>
                  </div>
                )
              }
            />
          ))
        )}
      </div>
    </main>
  );
}
