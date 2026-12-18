"use client";

const COLORS = ["var(--color-accent)", "#ffffff", "#FFD60A", "#5AC8FA", "#FF8FA3"];

// Fixed pieces, so the burst looks the same every time and renders the same on server and client.
const PIECES = Array.from({ length: 46 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const r = a - Math.floor(a);
  const b = Math.sin(i * 78.233) * 12543.123;
  const s = b - Math.floor(b);
  return {
    dx: Math.round(-330 + r * 400),
    dy: Math.round(260 + s * 480),
    up: Math.round(10 + s * 40),
    spin: Math.round(300 + r * 500) * (i % 2 ? 1 : -1),
    w: 6 + (i % 3) * 2,
    h: i % 4 === 0 ? 6 : 12,
    round: i % 5 === 0,
    color: COLORS[i % COLORS.length],
    delay: (i % 6) * 0.03,
  };
});

/** A one-off confetti burst from the top right of its (relative) parent. */
export function ConfettiBurst() {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[inherit]" aria-hidden>
      {PIECES.map((p, i) => (
        <span
          key={i}
          className="confetti-burst absolute"
          style={
            {
              right: 70,
              top: 50,
              width: p.w,
              height: p.h,
              background: p.color,
              borderRadius: p.round ? "50%" : 2,
              animationDelay: `${p.delay}s`,
              "--dx": `${p.dx}px`,
              "--dy": `${p.dy}px`,
              "--up": `${-p.up}px`,
              "--spin": `${p.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
