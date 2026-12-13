"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { fetchCurrentSeries, fetchFollows, type FeedItem, type FollowStatus } from "@/lib/social";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { FeedCard } from "@/components/Feed";
import { FollowButton } from "@/components/FollowButton";
import { Avatar, ButtonLink, Header, Spinner } from "@/components/ui";

export default function ProfilePage() {
  const { ready, session } = useAuth();
  if (!ready) return <Spinner />;
  return <ProfileRoute me={session?.user.id} />;
}

// Reads the URL only after auth has loaded, so the page shell can prerender.
function ProfileRoute({ me }: { me?: string }) {
  const { username } = useParams<{ username: string }>();
  const name = decodeURIComponent(username);
  return me ? <UserProfile username={name} me={me} /> : <SignedOutInvite username={name} />;
}

function SignedOutInvite({ username }: { username: string }) {
  return (
    <main className="safe-bottom flex flex-1 flex-col px-5">
      <Header title="Tickbox" back="/" />
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Avatar name={username} size={72} />
        <h1 className="mt-4 text-2xl font-bold">@{username} invited you</h1>
        <p className="mt-2 max-w-64 text-sm text-muted">
          Create an account or log in, then search for @{username} in Add friends to follow them.
        </p>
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

function UserProfile({ username, me }: { username: string; me: string }) {
  const [person, setPerson] = useState<Profile | null | undefined>(undefined);
  const [status, setStatus] = useState<FollowStatus>("none");
  const [items, setItems] = useState<FeedItem[]>([]);
  const [version, setVersion] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data } = await supabase.from("profiles").select("*").ilike("username", username).maybeSingle();
      const p = data as Profile | null;
      if (!p) {
        if (live) setPerson(null);
        return;
      }
      const [{ following }, rows, { data: st }] = await Promise.all([
        fetchFollows(me),
        fetchCurrentSeries([p.id]),
        supabase.rpc("profile_stats", { target: p.id }),
      ]);
      if (!live) return;
      setStats(((st as Stats[] | null) ?? [])[0] ?? null);
      setPerson(p);
      setStatus(following.get(p.id) ?? "none");
      setItems(rows.map((r) => ({ ...r, owner: p })));
    })();
    return () => {
      live = false;
    };
  }, [username, me, version]);

  if (person === undefined) return <Spinner />;
  if (person === null)
    return (
      <main>
        <Header title="Not found" back="/" />
        <p className="px-5 text-muted">No one has the username @{username}.</p>
      </main>
    );

  const isMe = person.id === me;
  const canSee = isMe || !person.is_private || status === "accepted";

  return (
    <main className="flex flex-1 flex-col">
      <Header title="" back />
      <div className="flex items-center gap-4 px-5">
        <Avatar name={person.display_name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold">{person.display_name}</h1>
          <div className="text-sm text-muted">
            @{person.username} · {person.is_private ? "Private" : "Public"}
          </div>
        </div>
      </div>
      {!isMe && (
        <div className="mt-4 px-5">
          <FollowButton
            me={me}
            target={person.id}
            status={status}
            onChange={(s) => {
              setStatus(s);
              setVersion((v) => v + 1);
            }}
          />
        </div>
      )}
      {canSee && stats && (
        <div className="mt-4 grid grid-cols-3 gap-2 px-5">
          <Stat value={stats.series_finished} label="series finished" />
          <Stat value={stats.longest_streak} label="longest streak" unit={stats.longest_streak === 1 ? "day" : "days"} />
          <Stat value={stats.total_photos} label={stats.total_photos === 1 ? "photo" : "photos"} />
        </div>
      )}
      <div className="mt-4 flex-1 border-t border-line pb-10">
        {!canSee ? (
          <p className="px-5 py-10 text-center text-sm text-muted">
            {status === "pending"
              ? `Request sent. You'll see ${person.display_name}'s series once they approve.`
              : `This account is private. Follow ${person.display_name} to see their series.`}
          </p>
        ) : items.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">No series on the go right now.</p>
        ) : (
          items.map((item) => <FeedCard key={item.series.id} item={item} me={me} />)
        )}
      </div>
    </main>
  );
}

type Stats = { series_finished: number; longest_streak: number; total_photos: number };

function Stat({ value, label, unit }: { value: number; label: string; unit?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-2 py-3 text-center">
      <div className="text-2xl font-bold text-accent">
        {value}
        {unit && <span className="ml-1 text-sm font-semibold">{unit}</span>}
      </div>
      <div className="mt-0.5 text-[11px] leading-tight text-muted">{label}</div>
    </div>
  );
}
