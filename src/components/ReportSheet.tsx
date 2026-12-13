"use client";

import { useState } from "react";
import { report, type ReportReason } from "@/lib/social";
import { cx } from "./ui";

const REASONS: [ReportReason, string][] = [
  ["harassment", "Bullying or harassment"],
  ["inappropriate", "Nudity or inappropriate"],
  ["spam", "Spam"],
  ["other", "Something else"],
];

/** Bottom sheet to report a photo or a comment. */
export function ReportSheet({
  target,
  what,
  onClose,
}: {
  target: { postId?: string; commentId?: string };
  what: "photo" | "comment";
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function send() {
    if (!reason) return;
    setState("busy");
    setError("");
    try {
      await report(target, reason, details);
      setState("done");
    } catch (e) {
      setError((e as Error).message || "Couldn't send the report. Try again.");
      setState("idle");
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Report ${what}`}
        className="safe-bottom mx-auto w-full max-w-md rounded-t-3xl bg-card p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {state === "done" ? (
          <div className="py-4 text-center">
            <div className="text-3xl">✅</div>
            <h2 className="mt-2 text-lg font-bold">Thanks for telling us</h2>
            <p className="mt-1 text-sm text-muted">We&apos;ll take a look. You can also block this person from their profile.</p>
            <button onClick={onClose} className="mt-5 h-12 w-full rounded-full bg-accent font-semibold text-black">
              Done
            </button>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-bold">Report this {what}</h2>
            <p className="mt-1 text-sm text-muted">They won&apos;t know who reported it.</p>
            <div className="mt-4 space-y-2">
              {REASONS.map(([key, text]) => (
                <button
                  key={key}
                  onClick={() => setReason(key)}
                  aria-pressed={reason === key}
                  className={cx(
                    "flex h-12 w-full items-center rounded-2xl border px-4 text-left text-[15px]",
                    reason === key ? "border-accent bg-accent/10 font-semibold" : "border-line bg-card-2",
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 300))}
              placeholder="Anything else we should know? (optional)"
              rows={2}
              className="mt-3 w-full resize-none rounded-2xl border border-line bg-card-2 px-4 py-3 text-[16px] outline-none placeholder:text-muted focus:border-accent"
            />
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            <div className="mt-4 flex gap-3">
              <button onClick={onClose} className="h-12 flex-1 rounded-full border border-line font-semibold">
                Cancel
              </button>
              <button
                onClick={send}
                disabled={!reason || state === "busy"}
                className="h-12 flex-1 rounded-full bg-danger font-semibold text-black disabled:opacity-40"
              >
                {state === "busy" ? "Sending…" : "Report"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
