"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { takeNext } from "@/lib/challenges";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button, ErrorText, Field, Header, PasswordField } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message === "Invalid login credentials" ? "That email and password don't match." : error.message);
    else router.replace(takeNext());
  }

  return (
    <main className="flex flex-1 flex-col">
      <Header title="Log in" back="/" />
      <form onSubmit={submit} className="safe-bottom flex flex-1 flex-col gap-5 px-5">
        <Field label="Email" type="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <PasswordField
          label="Password"
          placeholder="Your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <ErrorText>{error}</ErrorText>
        <div className="mt-auto space-y-3 pt-4 text-center">
          <Button type="submit" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </Button>
          <p className="pb-2 text-sm text-muted">
            New to Tickbox?{" "}
            <Link href="/signup" className="font-semibold text-accent">
              Create account
            </Link>
          </p>
        </div>
      </form>
    </main>
  );
}
