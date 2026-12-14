"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "outline" | "ghost" | "danger";
type BtnProps = ComponentProps<"button"> & { variant?: Variant };

const btnBase =
  "flex h-14 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
const btnVariants = {
  primary: "bg-accent text-accent-ink",
  outline: "border border-line bg-black text-white",
  ghost: "text-white",
  danger: "bg-danger text-white",
};

export function Button({ variant = "primary", className, ...props }: BtnProps) {
  return <button className={cx(btnBase, btnVariants[variant], className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(btnBase, btnVariants[variant], className)} {...props} />;
}

export function BackButton({ href }: { href?: string }) {
  const router = useRouter();
  return (
    <button
      aria-label="Back"
      onClick={() => (href ? router.push(href) : window.history.length > 1 ? router.back() : router.push("/"))}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card-2"
    >
      <Icon.Back />
    </button>
  );
}

export function Header({
  title,
  back,
  right,
  center,
}: {
  title: string;
  back?: string | true;
  right?: ReactNode;
  center?: boolean;
}) {
  return (
    <header className="safe-top flex items-center gap-3 px-5 pb-3">
      {back && <BackButton href={back === true ? undefined : back} />}
      <h1 className={cx("flex-1 truncate text-2xl font-bold tracking-tight", center && "pr-10 text-center text-lg")}>
        {title}
      </h1>
      {right}
    </header>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-2 text-[13px] font-medium text-muted">{children}</div>;
}

export function Field({
  label,
  hint,
  className,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  return (
    <label className="block">
      <Label>{label}</Label>
      <input
        className={cx(
          "h-14 w-full rounded-2xl border border-line bg-card px-4 text-[15px] text-white outline-none placeholder:text-muted focus:border-accent",
          className,
        )}
        {...props}
      />
      {hint && <div className="mt-2 text-xs text-muted">{hint}</div>}
    </label>
  );
}

export function PasswordField({ label, ...props }: Omit<ComponentProps<"input">, "type"> & { label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Field label={label} type={show ? "text" : "password"} className="pr-14" autoCapitalize="none" autoCorrect="off" spellCheck={false} {...props} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute bottom-0 right-1 flex h-14 w-12 items-center justify-center text-muted hover:text-white"
      >
        {show ? <Icon.EyeOff /> : <Icon.Eye />}
      </button>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative h-8 w-14 shrink-0 rounded-full transition",
        checked ? "bg-accent" : "bg-line",
      )}
    >
      <span
        className={cx(
          "absolute top-1 h-6 w-6 rounded-full transition-all",
          checked ? "left-7 bg-black" : "left-1 bg-white",
        )}
      />
    </button>
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-2xl border border-line bg-card", className)} {...props} />;
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  return (
    <div
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className="flex shrink-0 items-center justify-center rounded-full bg-card-2 font-semibold"
    >
      {initials}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-20">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
      {children}
    </p>
  );
}

const s = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const Icon = {
  Back: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  ),
  Check: ({ size = 16 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" {...s} strokeWidth={3}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  Plus: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...s} strokeWidth={2.5}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Minus: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" {...s} strokeWidth={2.5}>
      <path d="M5 12h14" />
    </svg>
  ),
  Camera: ({ size = 22 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" {...s}>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  ),
  User: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  ),
  AddUser: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...s}>
      <circle cx="10" cy="8" r="4" />
      <path d="M2 21c0-4.4 3.6-7 8-7s8 2.6 8 7M19 8v6M16 11h6" />
    </svg>
  ),
  Trophy: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" {...s}>
      <path d="M8 4h8v5a4 4 0 01-8 0V4zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8M10 17h4" />
    </svg>
  ),
  Eye: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  EyeOff: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <path d="M10.6 5.1A10.4 10.4 0 0112 5c6.4 0 10 7 10 7a17.6 17.6 0 01-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2M3 3l18 18" />
    </svg>
  ),
  Gallery: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  ),
  Group: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  Chart: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  Bell: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 003.4 0" />
    </svg>
  ),
  Close: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  Flip: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" {...s}>
      <path d="M20 12a8 8 0 01-14.3 4.9M4 12a8 8 0 0114.3-4.9M18 3v4h-4M6 21v-4h4" />
    </svg>
  ),
  Chevron: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...s}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  ),
  Share: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" {...s}>
      <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
    </svg>
  ),
  Sparkle: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...s}>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />
    </svg>
  ),
};
