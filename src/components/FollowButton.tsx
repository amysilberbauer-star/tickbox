"use client";

import { useState } from "react";
import { follow, unfollow, type FollowStatus } from "@/lib/social";
import { Icon, cx } from "./ui";

export function FollowButton({
  me,
  target,
  status,
  onChange,
}: {
  me: string;
  target: string;
  status: FollowStatus;
  onChange?: (s: FollowStatus) => void;
}) {
  const [state, setState] = useState(status);
  const [busy, setBusy] = useState(false);

  async function click() {
    setBusy(true);
    try {
      if (state === "none") {
        const s = await follow(me, target);
        setState(s);
        onChange?.(s);
      } else {
        await unfollow(me, target);
        setState("none");
        onChange?.("none");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={click}
      disabled={busy}
      className={cx(
        "flex h-9 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-50",
        state === "none" ? "bg-accent text-black" : "border border-line text-white",
      )}
    >
      {state === "accepted" && <Icon.Check size={14} />}
      {state === "none" ? "Follow" : state === "pending" ? "Requested" : "Following"}
    </button>
  );
}
