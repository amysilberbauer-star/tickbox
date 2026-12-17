"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { shareImage } from "@/lib/collage";
import { Icon } from "./ui";

/**
 * Builds the collage, shows it full screen, and only opens the share sheet
 * when you tap Share (so you see exactly what you're sharing).
 */
export function CollagePreview({
  build,
  name,
  text,
  onClose,
}: {
  build: () => Promise<Blob>;
  name: string;
  text: string;
  onClose: () => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let live = true;
    let made = "";
    build()
      .then((b) => {
        if (!live) return;
        made = URL.createObjectURL(b);
        setBlob(b);
        setUrl(made);
      })
      .catch(() => live && setError("Couldn't make the collage. Try again."));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [build]);

  async function share() {
    if (!blob) return;
    setSharing(true);
    setError("");
    try {
      await shareImage(blob, name, text);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Couldn't open sharing. Try again.");
    }
    setSharing(false);
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-md flex-col bg-black" role="dialog" aria-modal="true" aria-label="Collage preview">
      <header className="safe-top flex items-center gap-3 px-4 pb-3">
        <button aria-label="Close" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-card-2">
          <Icon.Close />
        </button>
        <h2 className="text-lg font-bold">Your collage</h2>
      </header>
      <div className="flex-1 overflow-y-auto px-4">
        {url ? (
          <img src={url} alt={`Collage of ${name}`} className="w-full rounded-2xl border border-line" />
        ) : error ? (
          <p className="py-20 text-center text-sm text-danger">{error}</p>
        ) : (
          <p className="py-20 text-center text-sm text-muted">Making your collage…</p>
        )}
      </div>
      <div className="safe-bottom space-y-2 px-4 pt-3">
        {error && url && <p className="text-center text-sm text-danger">{error}</p>}
        <button
          onClick={share}
          disabled={!blob || sharing}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-semibold text-black disabled:opacity-40"
        >
          <Icon.Share /> {sharing ? "Opening…" : "Share"}
        </button>
      </div>
    </div>
  );
}
