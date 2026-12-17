"use client";

import { useEffect, useRef, useState } from "react";

const TRIGGER = 80;

/** True when something under the finger is its own pop-up or scroll box. */
function insideOverlay(el: Element | null) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.position === "fixed") return true;
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight && n.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Pull down at the top of a page to reload it. The Home Screen app has no
 * browser pull-to-refresh of its own, so this only runs there; in Safari the
 * built-in one still works.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [loading, setLoading] = useState(false);
  const pullRef = useRef(0);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;

    let startY = 0;
    let startX = 0;
    let active = false;
    const set = (v: number) => {
      pullRef.current = v;
      setPull(v);
    };
    const start = (e: TouchEvent) => {
      active = window.scrollY <= 0 && e.touches.length === 1 && !insideOverlay(e.target as Element);
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
    };
    const move = (e: TouchEvent) => {
      if (!active) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;
      if (window.scrollY > 0 || dy <= 0 || Math.abs(dx) > dy) {
        if (pullRef.current) set(0);
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) active = false;
        return;
      }
      // Resist a little, like the native one.
      set(Math.min(130, dy * 0.5));
    };
    const end = () => {
      if (!active) return;
      active = false;
      if (pullRef.current >= TRIGGER) {
        setLoading(true);
        set(TRIGGER);
        window.location.reload();
      } else set(0);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, []);

  if (!pull && !loading) return null;
  const ready = pull >= TRIGGER;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
      style={{ top: `calc(env(safe-area-inset-top) + ${pull * 0.6}px)`, opacity: Math.min(1, pull / 40) }}
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-card-2 shadow-lg">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke={ready ? "var(--color-accent)" : "currentColor"}
          strokeWidth="2.5"
          strokeLinecap="round"
          className={loading ? "animate-spin" : ""}
          style={loading ? undefined : { transform: `rotate(${pull * 3}deg)` }}
        >
          <path d="M21 12a9 9 0 1 1-3-6.7" />
          <path d="M21 4v5h-5" />
        </svg>
      </div>
    </div>
  );
}
