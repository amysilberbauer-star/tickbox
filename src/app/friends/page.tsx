"use client";

import { RequireAuth } from "@/components/RequireAuth";
import { Header, Icon } from "@/components/ui";

export default function FriendsPage() {
  return (
    <RequireAuth>
      <main className="flex flex-1 flex-col">
        <Header title="Add friends" back="/" />
        <div className="mx-5 mt-6 rounded-3xl border border-dashed border-line p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-card-2 text-accent">
            <Icon.AddUser />
          </div>
          <h2 className="mt-4 text-lg font-bold">Friends are coming next</h2>
          <p className="mt-1 text-sm text-muted">
            Soon you&apos;ll be able to follow friends and see their posts on your home feed.
          </p>
        </div>
      </main>
    </RequireAuth>
  );
}
