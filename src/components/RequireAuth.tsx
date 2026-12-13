"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { Spinner } from "./ui";

/** Shows children only when signed in; otherwise sends people to the welcome screen. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { ready, session } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (ready && !session) router.replace("/");
  }, [ready, session, router]);
  if (!ready || !session) return <Spinner />;
  return <>{children}</>;
}
