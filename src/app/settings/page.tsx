"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchFollows } from "@/lib/social";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar, Button, Header, Icon, Toggle } from "@/components/ui";

export default function SettingsPage() {
  return (
    <RequireAuth>
      <Settings />
    </RequireAuth>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-medium text-muted">{title}</h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">{children}</div>
    </section>
  );
}

function Row({ title, body, right }: { title: string; body: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex-1">
        <div className="text-[15px] font-semibold">{title}</div>
        <div className="text-xs text-muted">{body}</div>
      </div>
      {right}
    </div>
  );
}

function Settings() {
  const router = useRouter();
  const { session, profile, refreshProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [requests, setRequests] = useState(0);
  const [followers, setFollowers] = useState(0);

  useEffect(() => {
    if (!profile) return;
    fetchFollows(profile.id).then(({ followers: f }) => {
      const all = [...f.values()];
      setRequests(all.filter((s) => s === "pending").length);
      setFollowers(all.filter((s) => s === "accepted").length);
    });
  }, [profile]);

  if (!profile) return null;

  async function update(patch: Partial<{ is_private: boolean; notify_congrats: boolean }>) {
    setSaving(true);
    await supabase.from("profiles").update(patch).eq("id", profile!.id);
    await refreshProfile();
    setSaving(false);
  }

  async function logOut() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Settings" back="/" />
      <div className="safe-bottom flex-1 space-y-6 px-5">
        <Link href={`/u/${profile.username}`} className="flex items-center gap-3">
          <Avatar name={profile.display_name} size={48} />
          <div>
            <div className="text-lg font-bold">{profile.display_name}</div>
            <div className="text-sm text-muted">@{profile.username}</div>
          </div>
        </Link>

        <Section title="Privacy">
          <Row
            title="Private account"
            body={profile.is_private ? "Only people you approve can see your series" : "Off means anyone can follow you"}
            right={<Toggle label="Private account" checked={profile.is_private} onChange={(v) => !saving && update({ is_private: v })} />}
          />
          <Link href="/requests" className="block">
            <Row
              title="Follow requests"
              body={requests ? `${requests} ${requests === 1 ? "person wants" : "people want"} to follow you` : `No requests · ${followers} ${followers === 1 ? "follower" : "followers"}`}
              right={<Icon.Chevron />}
            />
          </Link>
          <Row title="Past series" body="Only you can ever see your past series" right={<Icon.Check />} />
        </Section>

        <Section title="Notifications">
          <Row title="Daily reminder" body="Set per series when you start it" />
          <Row
            title="Friends' congratulations"
            body="When someone cheers your finished series"
            right={
              <Toggle
                label="Friends' congratulations"
                checked={profile.notify_congrats}
                onChange={(v) => !saving && update({ notify_congrats: v })}
              />
            }
          />
        </Section>

        <Section title="Account">
          <Row title="Email" body={session?.user.email ?? ""} />
          <Row title="Signed in on this device" body="You stay signed in until you log out" right={<span className="text-accent"><Icon.Check /></span>} />
        </Section>

        <Button variant="outline" onClick={logOut}>
          Log out
        </Button>
        <div className="h-4" />
      </div>
    </main>
  );
}
