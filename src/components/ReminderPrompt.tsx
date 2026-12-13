"use client";

import { useEffect, useState } from "react";
import { enablePush, pushState, type PushState } from "@/lib/push";

/** Nudges the owner to turn on phone notifications so reminders can arrive. */
export function ReminderPrompt({ time }: { time: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  if (state !== "off" && state !== "needs-install") return null;
  const hhmm = time.slice(0, 5);

  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-3 text-sm">
      {state === "needs-install" ? (
        <p className="text-muted">
          To get your {hhmm} reminder on iPhone, add Tickbox to your Home Screen (tap Share, then Add to Home Screen) and open it
          from there.
        </p>
      ) : (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-muted">Get a reminder at {hhmm} each day.</p>
          <button
            onClick={async () => {
              try {
                setState(await enablePush());
              } catch (e) {
                setError((e as Error).message);
              }
            }}
            className="h-9 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-black"
          >
            Turn on
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
