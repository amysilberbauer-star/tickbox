"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/auth";
import { shortDate } from "@/lib/dates";
import {
  addComment,
  deleteComment,
  fetchComments,
  fetchHighFives,
  giveHighFive,
  takeBackHighFive,
  type Comment,
} from "@/lib/social";
import type { Post, PostRun, Profile, Series } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { StatsOverlay, StravaCredit } from "./RunStats";
import { StatsInput, draftFrom, readStats, statsText } from "./StatsInput";
import { ReportSheet } from "./ReportSheet";
import { Avatar, Icon, cx } from "./ui";

/** Full-screen view of one photo with its high fives and comments. */
export function PhotoSheet({
  post,
  series,
  owner,
  me,
  url,
  onClose,
  onChange,
  run,
  totalMetres,
  pager,
}: {
  /** Flick between several people's photos (a group day pile). */
  pager?: { index: number; total: number; onPrev: () => void; onNext: () => void };
  run?: PostRun;
  totalMetres?: number;
  post: Post;
  series: Series;
  owner: Profile;
  me: string;
  url?: string;
  onClose: () => void;
  onChange?: (counts: { highFives: string[]; comments: number }) => void;
}) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [fives, setFives] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reporting, setReporting] = useState<{ postId?: string; commentId?: string } | null>(null);
  const listEnd = useRef<HTMLDivElement>(null);
  const isMine = owner.id === me;
  const { profile } = useAuth();
  // Typed-in stats can be added or fixed later by the owner.
  const [typed, setTyped] = useState({ stat_value: post.stat_value, stat_seconds: post.stat_seconds });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom(post.stat_value, post.stat_seconds));
  const [statsError, setStatsError] = useState("");
  const shown = { ...post, ...typed };
  const swipeX = useRef<number | null>(null);

  async function saveStats() {
    if (!series.activity) return;
    const v = readStats(draft, series.activity);
    if (typeof v === "string") return setStatsError(v);
    setStatsError("");
    const { error: e } = await supabase.from("posts").update(v).eq("id", post.id);
    if (e) return setStatsError("Couldn't save. Try again.");
    setTyped(v);
    setEditing(false);
  }

  // Stop the feed behind from scrolling (and showing its scroll bar) while this is open.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    let live = true;
    Promise.all([fetchComments(post.id), fetchHighFives(post.id)]).then(([c, f]) => {
      if (!live) return;
      setComments(c.list);
      setPeople(c.people);
      setFives(f);
    });
    return () => {
      live = false;
    };
  }, [post.id]);

  useEffect(() => {
    if (comments) onChange?.({ highFives: fives, comments: comments.length });
  }, [comments, fives, onChange]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const c = await addComment(post.id, text);
      setComments((list) => [...(list ?? []), c]);
      if (profile) setPeople((m) => new Map(m).set(profile.id, profile));
      setText("");
      setTimeout(() => listEnd.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      const msg = (err as Error).message ?? "";
      setError(/a lot/.test(msg) ? msg : "Couldn't post your comment. Try again.");
    }
    setBusy(false);
  }

  async function toggleFive() {
    if (fives.includes(me)) {
      setFives((f) => f.filter((id) => id !== me));
      await takeBackHighFive(me, post.id);
    } else {
      setFives((f) => [...f, me]);
      await giveHighFive(post.id).catch(() => setFives((f) => f.filter((id) => id !== me)));
    }
  }

  const label = series.frequency === "weekly" ? shortDate(post.local_date) : `Day ${post.day_number} · ${shortDate(post.local_date)}`;

  // Drawn straight into <body>, so a feed post's own layering can't show through it.
  return createPortal(
    <div className="fixed inset-0 z-50 mx-auto flex max-w-md flex-col bg-black" role="dialog" aria-modal="true" aria-label="Photo">
      <header className="safe-top flex items-center gap-3 px-4 pb-2">
        <button aria-label="Close" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-card-2">
          <Icon.Close />
        </button>
        <Link href={`/u/${owner.username}`} className="flex min-w-0 flex-1 items-center gap-2">
          <Avatar name={owner.display_name} size={28} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{owner.display_name}</div>
            <div className="truncate text-xs text-muted">
              {series.name} · {label}
            </div>
          </div>
        </Link>
        {!isMine && (
          <button onClick={() => setReporting({ postId: post.id })} className="h-10 shrink-0 rounded-full px-3 text-sm text-muted">
            Report
          </button>
        )}
      </header>

      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
        <div
          className="relative mx-4 aspect-[3/4] touch-pan-y overflow-hidden rounded-3xl bg-card-2"
          onTouchStart={pager ? (e) => (swipeX.current = e.touches[0].clientX) : undefined}
          onTouchEnd={
            pager
              ? (e) => {
                  const start = swipeX.current;
                  swipeX.current = null;
                  if (start === null) return;
                  const dx = e.changedTouches[0].clientX - start;
                  if (dx < -40 && pager.index < pager.total - 1) pager.onNext();
                  else if (dx > 40 && pager.index > 0) pager.onPrev();
                }
              : undefined
          }
        >
          {url && <img src={url} alt={`${series.name} ${label}`} className="absolute inset-0 h-full w-full object-cover" />}
          <StatsOverlay post={shown} run={isMine ? run : undefined} activity={series.activity} totalMetres={totalMetres} size="lg" />
          {pager && pager.index > 0 && (
            <button aria-label="Previous photo" onClick={pager.onPrev} className="absolute inset-y-0 left-0 w-1/4" />
          )}
          {pager && pager.index < pager.total - 1 && (
            <button aria-label="Next photo" onClick={pager.onNext} className="absolute inset-y-0 right-0 w-1/4" />
          )}
        </div>
        {pager && pager.total > 1 && (
          <div className="mt-3 flex items-center justify-center gap-1.5" aria-label={`Photo ${pager.index + 1} of ${pager.total}`}>
            {Array.from({ length: pager.total }, (_, i) => (
              <span key={i} className={cx("h-1 w-5 rounded-full", i === pager.index ? "bg-white" : "bg-line")} />
            ))}
          </div>
        )}
        <div className="space-y-3 px-4 py-3">
          {isMine && run && <StravaCredit />}
          {isMine && series.activity && (
            <div className="rounded-2xl border border-line bg-card px-4 py-3 text-sm">
              {editing ? (
                <div className="space-y-2">
                  <div className="text-[13px] text-muted">{series.activity === "read" ? "Pages read" : "Distance and time"} (optional, friends see this)</div>
                  <StatsInput activity={series.activity} value={draft} onChange={setDraft} />
                  {statsError && <p className="text-danger">{statsError}</p>}
                  <div className="flex gap-2">
                    <button onClick={saveStats} className="h-9 rounded-full bg-accent px-4 font-semibold text-black">
                      Save
                    </button>
                    <button onClick={() => setEditing(false)} className="h-9 rounded-full border border-line px-4 font-semibold">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="flex-1 text-muted">
                    {typed.stat_value || typed.stat_seconds
                      ? `Friends see: ${statsText(series.activity, typed.stat_value, typed.stat_seconds)}`
                      : series.activity === "read"
                        ? "Pages (optional)"
                        : "Distance and time (optional)"}
                  </span>
                  <button onClick={() => setEditing(true)} className="font-semibold text-accent">
                    {typed.stat_value || typed.stat_seconds ? "Edit" : "Add"}
                  </button>
                </div>
              )}
            </div>
          )}
          {post.caption && <p className="text-[15px]">{post.caption}</p>}
          <div className="flex items-center gap-3">
            {!isMine && (
              <button
                onClick={toggleFive}
                aria-pressed={fives.includes(me)}
                className={cx(
                  "flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold",
                  fives.includes(me) ? "border-accent bg-accent text-black" : "border-line",
                )}
              >
                <span aria-hidden>🙌</span> {fives.includes(me) ? "High fived" : "High five"}
              </button>
            )}
            {fives.length > 0 && (
              <span className="text-sm text-muted">
                {fives.length} high {fives.length === 1 ? "five" : "fives"}
              </span>
            )}
          </div>

          <h2 className="pt-2 text-[13px] font-medium text-muted">
            Comments{comments && comments.length ? ` · ${comments.length}` : ""}
          </h2>
          {comments === null ? null : comments.length === 0 ? (
            <p className="text-sm text-muted">No comments yet. Say something encouraging!</p>
          ) : (
            comments.map((c) => {
              const who = people.get(c.user_id);
              const canDelete = c.user_id === me || isMine;
              return (
                <div key={c.id} className="flex gap-2.5">
                  <Avatar name={who?.display_name ?? "?"} size={30} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug">
                      <b>{who?.display_name ?? "Someone"}</b> {c.body}
                    </p>
                    {c.user_id !== me && (
                      <button onClick={() => setReporting({ commentId: c.id })} className="mr-3 mt-0.5 text-xs text-muted">
                        Report
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={async () => {
                          await deleteComment(c.id);
                          setComments((list) => (list ?? []).filter((x) => x.id !== c.id));
                        }}
                        className="mt-0.5 text-xs text-muted"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEnd} />
        </div>
      </div>

      {reporting && (
        <ReportSheet target={reporting} what={reporting.commentId ? "comment" : "photo"} onClose={() => setReporting(null)} />
      )}
      <form onSubmit={send} className="safe-bottom border-t border-line bg-black px-4 pt-3">
        {error && <p className="mb-2 text-xs text-danger">{error}</p>}
        <div className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 200))}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            className="h-11 min-w-0 flex-1 rounded-full border border-line bg-card px-4 text-[16px] outline-none placeholder:text-muted focus:border-accent"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-black disabled:opacity-40"
          >
            Post
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
