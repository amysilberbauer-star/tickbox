"use client";

import { useEffect, useState } from "react";
import { approveRequest, declineRequest, fetchFollows, fetchProfiles, follow, type FollowStatus } from "@/lib/social";
import type { Profile } from "@/lib/types";
import { PersonRow } from "./PersonRow";
import { Avatar, Button } from "./ui";

/**
 * Pending follow requests with Accept / Decline. After accepting someone you
 * don't already follow, offers to follow them back.
 */
export function FollowRequests({
  me,
  emptyText,
  onFollowed,
  heading,
}: {
  me: string;
  emptyText?: string;
  onFollowed?: (id: string, status: FollowStatus) => void;
  /** Show a "Follow requests · N" heading when there are requests. */
  heading?: boolean;
}) {
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [following, setFollowing] = useState<Map<string, FollowStatus>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [followBack, setFollowBack] = useState<Profile | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const { followers, following: fol } = await fetchFollows(me);
      const ids = [...followers].filter(([, s]) => s === "pending").map(([id]) => id);
      const profiles = await fetchProfiles(ids);
      if (!live) return;
      setFollowing(fol);
      setPeople(ids.map((id) => profiles.get(id)).filter(Boolean) as Profile[]);
    })();
    return () => {
      live = false;
    };
  }, [me]);

  async function accept(p: Profile) {
    setBusy(p.id);
    await approveRequest(me, p.id);
    setPeople((list) => (list ?? []).filter((x) => x.id !== p.id));
    setBusy(null);
    if (!following.has(p.id)) setFollowBack(p);
  }

  async function decline(p: Profile) {
    setBusy(p.id);
    await declineRequest(me, p.id);
    setPeople((list) => (list ?? []).filter((x) => x.id !== p.id));
    setBusy(null);
  }

  async function doFollowBack() {
    if (!followBack) return;
    setSending(true);
    try {
      const s = await follow(me, followBack.id);
      setFollowing((m) => new Map(m).set(followBack.id, s));
      onFollowed?.(followBack.id, s);
    } finally {
      setSending(false);
      setFollowBack(null);
    }
  }

  if (people === null) return null;

  return (
    <>
      {heading && people.length > 0 && (
        <h2 className="mb-1 text-[13px] font-medium text-muted">Follow requests · {people.length}</h2>
      )}
      {people.length === 0
        ? emptyText && <p className="py-6 text-center text-sm text-muted">{emptyText}</p>
        : people.map((p) => (
            <PersonRow
              key={p.id}
              person={p}
              subtitle="Wants to follow you"
              right={
                <div className="flex gap-2">
                  <button
                    onClick={() => decline(p)}
                    disabled={busy === p.id}
                    className="h-9 rounded-full border border-line px-3 text-sm font-semibold disabled:opacity-50"
                  >
                    Decline
                  </button>
                  <button
                    onClick={() => accept(p)}
                    disabled={busy === p.id}
                    className="h-9 rounded-full bg-accent px-3 text-sm font-semibold text-black disabled:opacity-50"
                  >
                    Accept
                  </button>
                </div>
              }
            />
          ))}

      {followBack && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center" onClick={() => setFollowBack(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Follow back?"
            className="safe-bottom mx-auto w-full max-w-md rounded-t-3xl border border-line bg-card p-6 text-center sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center">
              <Avatar name={followBack.display_name} size={64} />
            </div>
            <h2 className="mt-4 text-xl font-bold">Follow back?</h2>
            <p className="mt-1 text-sm text-muted">
              {followBack.display_name} can now see your series. Follow them back to see theirs on your feed.
            </p>
            <div className="mt-6 space-y-2">
              <Button onClick={doFollowBack} disabled={sending}>
                {sending ? "Following…" : `Follow ${followBack.display_name}`}
              </Button>
              <Button variant="ghost" onClick={() => setFollowBack(null)}>
                Not now
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
