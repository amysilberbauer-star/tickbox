"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import {
  activityLine,
  fetchCurrentSeries,
  fetchFollows,
  fetchProfiles,
  searchProfiles,
  type FollowStatus,
} from "@/lib/social";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { FollowButton } from "@/components/FollowButton";
import { PersonRow } from "@/components/PersonRow";
import { RequireAuth } from "@/components/RequireAuth";
import { Header, Spinner } from "@/components/ui";

export default function FriendsPage() {
  return (
    <RequireAuth>
      <Friends />
    </RequireAuth>
  );
}

type Person = { profile: Profile; status: FollowStatus; line: string };

function Friends() {
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const [following, setFollowing] = useState<Person[] | null>(null);
  const [suggested, setSuggested] = useState<Person[]>([]);
  const [requests, setRequests] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Person[] | null>(null);
  const [statuses, setStatuses] = useState<Map<string, FollowStatus>>(new Map());
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (!me) return;
    let live = true;
    (async () => {
      const { following: fol, followers } = await fetchFollows(me);
      const followIds = [...fol.keys()];
      // Suggestions: people who follow you that you don't follow back, then
      // recently joined public accounts.
      const followBack = [...followers].filter(([id, s]) => s === "accepted" && !fol.has(id)).map(([id]) => id);
      const { data: recent } = await supabase
        .from("profiles")
        .select("*")
        .eq("is_private", false)
        .neq("id", me)
        .order("created_at", { ascending: false })
        .limit(15);
      const recentIds = ((recent as Profile[]) ?? []).map((p) => p.id).filter((id) => !fol.has(id));
      const suggestIds = [...new Set([...followBack, ...recentIds])].slice(0, 8);
      const profiles = await fetchProfiles([...followIds, ...suggestIds]);
      const rows = await fetchCurrentSeries([...followIds, ...suggestIds]);
      const line = (id: string) => activityLine(rows.filter((r) => r.series.user_id === id));
      if (!live) return;
      setStatuses(new Map(fol));
      setRequests([...followers.values()].filter((s) => s === "pending").length);
      setFollowing(
        followIds
          .filter((id) => profiles.has(id))
          .map((id) => ({ profile: profiles.get(id)!, status: fol.get(id)!, line: line(id) })),
      );
      setSuggested(
        suggestIds
          .filter((id) => profiles.has(id))
          .map((id) => ({ profile: profiles.get(id)!, status: "none" as FollowStatus, line: line(id) })),
      );
    })();
    return () => {
      live = false;
    };
  }, [me]);

  useEffect(() => {
    if (!me) return;
    let live = true;
    const t = setTimeout(async () => {
      if (query.trim().length < 2) {
        if (live) setResults(null);
        return;
      }
      const found = await searchProfiles(me, query);
      if (live) setResults(found.map((p) => ({ profile: p, status: "none", line: "" })));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, me]);

  async function invite() {
    if (!profile) return;
    const url = `${window.location.origin}/u/${profile.username}`;
    const text = `Follow me on Tickbox, where I post one photo a day for my goals.`;
    try {
      if (navigator.share) await navigator.share({ title: "Tickbox", text, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("Link copied");
      }
    } catch {
      /* share sheet closed */
    }
  }

  const button = (p: Person) => (
    <FollowButton
      key={`${p.profile.id}-${statuses.get(p.profile.id) ?? p.status}`}
      me={me}
      target={p.profile.id}
      status={statuses.get(p.profile.id) ?? p.status}
      onChange={(s) => setStatuses((m) => new Map(m).set(p.profile.id, s))}
    />
  );

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Add friends" back="/" />
      <div className="flex-1 space-y-5 px-5 pb-10">
        <p className="text-sm text-muted">Follow friends and their posts show up on your home feed.</p>

        <label className="flex h-12 items-center gap-2 rounded-2xl border border-line bg-card px-4 focus-within:border-accent">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or username"
            autoCapitalize="none"
            autoCorrect="off"
            className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
        </label>

        {results ? (
          <section>
            <h2 className="mb-1 text-[13px] font-medium text-muted">Results</h2>
            {results.length === 0 ? (
              <p className="py-4 text-sm text-muted">No one found. Try their username, or send them an invite link.</p>
            ) : (
              results.map((p) => <PersonRow key={p.profile.id} person={p.profile} right={button(p)} />)
            )}
          </section>
        ) : (
          <>
            <button
              onClick={invite}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-semibold"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" />
              </svg>
              {copied || "Invite friends with a link"}
            </button>

            {requests > 0 && (
              <Link href="/requests" className="flex items-center justify-between rounded-2xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">
                {requests} {requests === 1 ? "person wants" : "people want"} to follow you
                <span>Review</span>
              </Link>
            )}

            {following === null ? (
              <Spinner />
            ) : (
              <>
                <section>
                  <h2 className="mb-1 text-[13px] font-medium text-muted">Following · {following.length}</h2>
                  {following.length === 0 ? (
                    <p className="py-2 text-sm text-muted">You&apos;re not following anyone yet.</p>
                  ) : (
                    following.map((p) => (
                      <PersonRow
                        key={p.profile.id}
                        person={p.profile}
                        subtitle={p.status === "pending" ? "Waiting for approval" : p.line}
                        right={button(p)}
                      />
                    ))
                  )}
                </section>
                {suggested.length > 0 && (
                  <section>
                    <h2 className="mb-1 text-[13px] font-medium text-muted">Suggested</h2>
                    {suggested.map((p) => (
                      <PersonRow key={p.profile.id} person={p.profile} subtitle={p.line} right={button(p)} />
                    ))}
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
