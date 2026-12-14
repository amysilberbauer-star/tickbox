"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { takeNext } from "@/lib/challenges";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button, ErrorText, Field, Header, PasswordField, Label, cx } from "@/components/ui";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const uname = username.trim().replace(/^@/, "");
    if (!/^[a-zA-Z0-9_.]{3,24}$/.test(uname)) {
      setError("Usernames are 3 to 24 letters, numbers, dots or underscores.");
      return;
    }
    if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Use at least 10 characters, with letters and numbers.");
      return;
    }
    setBusy(true);
    const { data: free } = await supabase.rpc("username_available", { name: uname });
    if (free === false) {
      setBusy(false);
      setError("That username is taken. Try another.");
      return;
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim(), username: uname, is_private: isPrivate },
        emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });
    setBusy(false);
    if (error) {
      // Someone took the same username a moment ago (the database refuses duplicates).
      setError(/database error saving new user/i.test(error.message) ? "That username is taken. Try another." : error.message);
      return;
    }
    if (data.session) router.replace(takeNext());
    else setCheckEmail(true);
  }

  if (checkEmail) {
    return (
      <main className="flex flex-1 flex-col">
        <Header title="Check your email" back="/" />
        <p className="px-5 text-[15px] text-muted">
          We sent a link to {email}. Tap it to confirm your account, then you&apos;re in.
        </p>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Create account" back="/" />
      <form onSubmit={submit} className="safe-bottom flex flex-1 flex-col gap-5 px-5">
        <Field label="Name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={50} autoComplete="name" />
        <Field
          label="Username"
          placeholder="Pick a username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
        />
        <Field label="Email" type="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <PasswordField
          label="Password"
          placeholder="10+ characters, letters and numbers"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={10}
          autoComplete="new-password"
        />
        <div>
          <Label>Your profile</Label>
          <div className="space-y-2">
            <PrivacyOption
              selected={isPrivate}
              onSelect={() => setIsPrivate(true)}
              title="Private"
              body="You approve who can follow you"
            />
            <PrivacyOption
              selected={!isPrivate}
              onSelect={() => setIsPrivate(false)}
              title="Public"
              body="Anyone can follow you"
            />
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="mt-auto space-y-3 pt-4 text-center">
          <p className="text-xs text-muted">You&apos;ll stay signed in on this device until you log out.</p>
          <Button type="submit" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </Button>
          <p className="pb-2 text-sm text-muted">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-accent">
              Log in
            </Link>
          </p>
        </div>
      </form>
    </main>
  );
}

function PrivacyOption({
  selected,
  onSelect,
  title,
  body,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  body: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cx(
        "flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left",
        selected ? "border-accent" : "border-line",
      )}
    >
      <span
        className={cx(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
          selected ? "border-accent" : "border-muted",
        )}
      >
        {selected && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
      </span>
      <span>
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-xs text-muted">{body}</span>
      </span>
    </button>
  );
}
