"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui";

// Follow requests now live on the Add friends page.
export default function RequestsPage() {
  const router = useRouter();
  useEffect(() => router.replace("/friends"), [router]);
  return <Spinner />;
}
