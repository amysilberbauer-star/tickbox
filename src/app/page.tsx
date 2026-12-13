"use client";

import { useAuth } from "@/lib/auth";
import { Feed } from "@/components/Feed";
import { Welcome } from "@/components/Welcome";
import { Spinner } from "@/components/ui";

export default function Home() {
  const { ready, session } = useAuth();
  if (!ready) return <Spinner />;
  return session ? <Feed /> : <Welcome />;
}
