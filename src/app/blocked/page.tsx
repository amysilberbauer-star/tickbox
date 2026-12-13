"use client";

import { useEffect, useState } from "react";
import { fetchBlocked, unblockUser } from "@/lib/social";
import type { Profile } from "@/lib/types";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar, Header, Spinner } from "@/components/ui";

export default function BlockedPage() {
  return (
    <RequireAuth>
      <Blocked />
    </RequireAuth>
  );
}

function Blocked() {
  const [list, setList] = useState<Profile[] | null>(null);

  useEffect(() => {
    let live = true;
    fetchBlocked().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Blocked people" back="/settings" />
      <div className="px-5 pb-10">
        <p className="mb-4 text-sm text-muted">
          People you block can&apos;t see your profile or series, follow you, comment, high five or join your groups. They aren&apos;t told.
        </p>
        {list === null ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">You haven&apos;t blocked anyone.</p>
        ) : (
          list.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-b border-line py-3">
              <Avatar name={p.display_name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{p.display_name}</div>
                <div className="truncate text-sm text-muted">@{p.username}</div>
              </div>
              <button
                onClick={async () => {
                  await unblockUser(p.id);
                  setList((l) => (l ?? []).filter((x) => x.id !== p.id));
                }}
                className="h-9 rounded-full border border-line px-4 text-sm font-semibold"
              >
                Unblock
              </button>
            </div>
          ))
        )}
      </div>
    </main>
  );
}
