"use client";

import { useEffect } from "react";

export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);
  return null;
}

/**
 * iPhone Safari (iOS 26) can draw `position: fixed; bottom: 0` bars behind its
 * floating address bar until the page is scrolled. Measure where bottom: 0
 * really lands compared with the part of the screen you can see, and expose
 * the difference as --bar-lift. It's 0 everywhere this bug doesn't happen,
 * including the Home Screen app.
 *
 * The Home Screen app has no address bar, and there iOS reports shifting
 * viewport sizes while you scroll (rubber-banding), which made the bar jump.
 * So the fix is switched off there.
 */
export function ViewportFix() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      document.documentElement.style.setProperty("--bar-lift", "0px");
      return;
    }
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;pointer-events:none;visibility:hidden";
    document.body.appendChild(probe);
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const landed = probe.getBoundingClientRect().bottom;
        const visibleBottom = vv.offsetTop + vv.height;
        const lift = Math.max(0, Math.round(landed - visibleBottom));
        // Ignore the keyboard: a big gap means it's open, and bars should stay put.
        document.documentElement.style.setProperty("--bar-lift", `${lift > 0 && lift < 160 ? lift : 0}px`);
      });
    };
    measure();
    vv.addEventListener("resize", measure);
    vv.addEventListener("scroll", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    const t = setTimeout(measure, 400);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", measure);
      vv.removeEventListener("scroll", measure);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      probe.remove();
    };
  }, []);
  return null;
}
