"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchFollows } from "@/lib/social";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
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
  const [push, setPush] = useState<PushState | null>(null);
  const [pushError, setPushError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    pushState().then(setPush).catch(() => setPush("unsupported"));
  }, []);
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
    // Stop this phone getting your reminders after you log out.
    await disablePush().catch(() => {});
    await supabase.auth.signOut();
    router.replace("/");
  }

  async function togglePush(on: boolean) {
    setPushError("");
    try {
      setPush(on ? await enablePush() : await disablePush());
    } catch (e) {
      setPushError((e as Error).message);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError("");
    const { data } = await supabase.auth.getSession();
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { authorization: `Bearer ${data.session?.access_token ?? ""}` },
    });
    if (!res.ok) {
      setDeleting(false);
      setDeleteError("Couldn't delete your account. Please try again.");
      return;
    }
    await disablePush().catch(() => {});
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

        <div className="grid grid-cols-2 gap-3">
          <Link href="/stats" className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
            <span className="text-accent">
              <Icon.Chart />
            </span>
            <span className="flex-1 text-[15px] font-semibold">Stats</span>
            <Icon.Chevron />
          </Link>
          <Link href="/groups" className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
            <span className="text-lg leading-none">💪</span>
            <span className="flex-1 text-[15px] font-semibold">Groups</span>
            <Icon.Chevron />
          </Link>
        </div>

        <Section title="Privacy">
          <Row
            title="Private account"
            body={profile.is_private ? "Only people you approve can see your series" : "Off means anyone can follow you"}
            right={<Toggle label="Private account" checked={profile.is_private} onChange={(v) => !saving && update({ is_private: v })} />}
          />
          <Link href="/friends" className="block">
            <Row
              title="Follow requests"
              body={requests ? `${requests} ${requests === 1 ? "person wants" : "people want"} to follow you` : `No requests · ${followers} ${followers === 1 ? "follower" : "followers"}`}
              right={<Icon.Chevron />}
            />
          </Link>
          <Row title="Past series" body="Only you can ever see your past series" right={<Icon.Check />} />
          <Link href="/blocked" className="block">
            <Row title="Blocked people" body="They can't see you, follow you, comment or join your groups" right={<Icon.Chevron />} />
          </Link>
        </Section>

        <Section title="Notifications">
          <Row
            title="Notifications on this phone"
            body={
              push === "on"
                ? "Daily reminders, the 8 pm nudge, high fives and more"
                : push === "needs-install"
                  ? "On iPhone, first add Tickbox to your Home Screen: tap Share, then Add to Home Screen. Open it from there."
                  : push === "denied"
                    ? "Blocked. Allow notifications for Tickbox in your phone or browser settings."
                    : push === "unsupported"
                      ? "This browser can't show notifications."
                      : "Turn on to get your daily reminders"
            }
            right={
              push === "on" || push === "off" ? (
                <Toggle label="Notifications on this phone" checked={push === "on"} onChange={togglePush} />
              ) : undefined
            }
          />
          {pushError && <p className="px-4 py-2 text-xs text-danger">{pushError}</p>}
          <Row title="Daily reminder" body="Set the time for each series when you start it" />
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
        <button onClick={() => setConfirmDelete(true)} className="w-full py-2 text-center text-sm font-semibold text-danger">
          Delete account
        </button>
        <div className="h-4" />

        {confirmDelete && (
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={() => !deleting && setConfirmDelete(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Delete account?"
              className="safe-bottom mx-auto w-full max-w-md rounded-t-3xl border border-line bg-card p-6 text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-xl font-bold">Delete your account?</h2>
              <p className="mt-2 text-sm text-muted">
                This permanently deletes your profile, every series and all your photos. It can&apos;t be undone.
              </p>
              {deleteError && <p className="mt-2 text-sm text-danger">{deleteError}</p>}
              <div className="mt-6 space-y-2">
                <Button onClick={deleteAccount} disabled={deleting} variant="danger">
                  {deleting ? "Deleting…" : "Delete everything"}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                  Keep my account
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
