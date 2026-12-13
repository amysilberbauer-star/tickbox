"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

// Photos live in a private bucket. We fetch short-lived signed links, which
// storage only hands out when the privacy rules allow it, and cache them.
const cache = new Map<string, { url: string; expires: number }>();
const TTL = 60 * 60; // seconds

export async function signPhotos(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now();
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const p of new Set(paths)) {
    const hit = cache.get(p);
    if (hit && hit.expires > now + 60_000) out[p] = hit.url;
    else missing.push(p);
  }
  if (missing.length) {
    const { data } = await supabase.storage.from("photos").createSignedUrls(missing, TTL);
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) {
        cache.set(item.path, { url: item.signedUrl, expires: now + TTL * 1000 });
        out[item.path] = item.signedUrl;
      }
    }
  }
  return out;
}

export function usePhotoUrls(paths: string[]): Record<string, string> {
  const key = paths.join("|");
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!key) return;
    let live = true;
    signPhotos(key.split("|")).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
  }, [key]);
  return urls;
}
