import { dateRange } from "./dates";
import { signPhotos } from "./photos";
import { seriesProgress } from "./progress";
import type { Post, Series } from "./types";

export type CollageTheme = "light" | "dark";
export type CollageFormat = "post" | "story";

const THEMES = {
  light: { bg: "#f4f4f3", ink: "#111111", soft: "#7a7a78", line: "#d6d6d4", tile: "#e2e2e0" },
  dark: { bg: "#0d0d0d", ink: "#f4f4f3", soft: "#8a8a88", line: "#2a2a2a", tile: "#1c1c1c" },
};
const ACCENT = "#7DD87F";

/** The app's own sans (Inter via next/font), already loaded on the page. */
function sansFamily() {
  const f = getComputedStyle(document.body).fontFamily;
  return f && f !== "" ? f : "Inter, system-ui, sans-serif";
}
let SANS = "Inter, system-ui, sans-serif";

function loadImages(paths: string[], urls: Record<string, string>) {
  return Promise.all(
    paths.map(
      (p) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          if (!urls[p]) return resolve(null);
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = urls[p];
        }),
    ),
  );
}

/** Letter-spaced small capitals. */
function caps(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, align: "left" | "center" | "right" = "left") {
  ctx.font = `600 ${size}px ${SANS}`;
  ctx.letterSpacing = `${size * 0.2}px`;
  const t = text.toUpperCase();
  const w = ctx.measureText(t).width;
  const sx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  ctx.textAlign = "left";
  ctx.fillText(t, sx, y);
  ctx.letterSpacing = "0px";
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, start: number, style: string) {
  let size = start;
  ctx.font = `${style} ${size}px ${SANS}`;
  while (size > 40 && ctx.measureText(text).width > max) {
    size -= 4;
    ctx.font = `${style} ${size}px ${SANS}`;
  }
  return size;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > max && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** Picks the column count that fills the box best. */
function layout(n: number, w: number, h: number, gap: number) {
  let best = { cols: 1, tileW: 0, tileH: 0, rows: 1 };
  for (let cols = 1; cols <= 12; cols++) {
    const rows = Math.ceil(Math.max(n, 1) / cols);
    let tileW = (w - gap * (cols - 1)) / cols;
    let tileH = tileW * (4 / 3);
    if (rows * tileH + gap * (rows - 1) > h) {
      tileH = (h - gap * (rows - 1)) / rows;
      tileW = tileH * (3 / 4);
    }
    if (tileW > best.tileW) best = { cols, tileW, tileH, rows };
  }
  // Prefer a grid with no half-empty last row if it's nearly as big.
  for (let cols = 2; cols <= 12; cols++) {
    if (n % cols !== 0) continue;
    const rows = n / cols;
    let tileW = (w - gap * (cols - 1)) / cols;
    let tileH = tileW * (4 / 3);
    if (rows * tileH + gap * (rows - 1) > h) {
      tileH = (h - gap * (rows - 1)) / rows;
      tileW = tileH * (3 / 4);
    }
    if (tileW >= best.tileW * 0.85 && (best.cols * best.rows !== n || tileW > best.tileW)) best = { cols, tileW, tileH, rows };
  }
  return best;
}

/**
 * Clean, neutral collage: bold sans title, the reason up top, a tight
 * square-cornered grid and a small green tick. "post" is 4:5, "story" 9:16.
 */
export async function buildChicCollage(
  series: Series,
  posts: Post[],
  format: CollageFormat,
  theme: CollageTheme = "light",
): Promise<Blob> {
  SANS = sansFamily();
  const urls = await signPhotos(posts.map((p) => p.photo_path));
  const images = await loadImages(
    posts.map((p) => p.photo_path),
    urls,
  );
  const c = THEMES[theme];
  const p = seriesProgress(series, posts);
  const first = posts[0]?.local_date;
  const last = posts[posts.length - 1]?.local_date;
  const story = format === "story";

  const W = 1080;
  const H = story ? 1920 : 1350;
  // Stories keep text clear of Instagram's buttons at the top and bottom.
  const top = story ? 250 : 88;
  const bottom = story ? 290 : 80;
  const side = story ? 88 : 80;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // Top row: tick + "Complete" on the left, length on the right.
  const kick = 22;
  let y = top + kick;
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(side + 2, y - 9);
  ctx.lineTo(side + 10, y - 1);
  ctx.lineTo(side + 26, y - 19);
  ctx.stroke();
  ctx.fillStyle = c.ink;
  caps(ctx, "Complete", side + 42, y, kick);
  ctx.fillStyle = c.soft;
  const length = p.weekly ? `${series.per_week}× a week` : `${series.total_days} days`;
  caps(ctx, length, W - side, y, kick, "right");

  // Title.
  y += story ? 60 : 44;
  ctx.fillStyle = c.ink;
  const titleSize = fitFont(ctx, series.name, W - side * 2, story ? 120 : 96, "800");
  ctx.letterSpacing = `${-titleSize * 0.03}px`;
  y += titleSize * 0.9;
  ctx.fillText(series.name, side, y);
  ctx.letterSpacing = "0px";

  // Dates.
  y += story ? 68 : 56;
  ctx.fillStyle = c.soft;
  ctx.font = `500 ${story ? 34 : 30}px ${SANS}`;
  if (first && last) ctx.fillText(dateRange(first, last), side, y);

  // Reason, with a short label.
  if (series.reason) {
    y += story ? 76 : 58;
    ctx.fillStyle = c.soft;
    caps(ctx, "Why", side, y, story ? 20 : 18);
    const size = story ? 46 : 38;
    ctx.font = `600 ${size}px ${SANS}`;
    ctx.fillStyle = c.ink;
    const lines = wrap(ctx, series.reason, W - side * 2);
    lines.forEach((l) => {
      y += size * 1.25;
      ctx.fillText(l, side, y);
    });
  }
  y += story ? 56 : 44;

  // Grid fills the rest.
  const footerH = 60;
  const gap = story ? 8 : 6;
  const areaW = W - side * 2;
  const areaH = H - bottom - footerH - y;
  const g = layout(posts.length, areaW, areaH, gap);
  const gridW = g.cols * g.tileW + gap * (g.cols - 1);
  const gridH = g.rows * g.tileH + gap * (g.rows - 1);
  const gx = (W - gridW) / 2;
  const gy = y + (areaH - gridH) / 2;
  images.forEach((img, i) => {
    const x = gx + (i % g.cols) * (g.tileW + gap);
    const ty = gy + Math.floor(i / g.cols) * (g.tileH + gap);
    ctx.fillStyle = c.tile;
    ctx.fillRect(x, ty, g.tileW, g.tileH);
    if (img) {
      // Cover-crop each photo into its tile.
      const r = g.tileW / g.tileH;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (sw / sh > r) sw = sh * r;
      else sh = sw / r;
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, ty, g.tileW, g.tileH);
    }
  });

  // Footer: hairline, then count and brand.
  const fy = H - bottom;
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(side, fy - 40);
  ctx.lineTo(W - side, fy - 40);
  ctx.stroke();
  ctx.fillStyle = c.soft;
  const unit = p.weekly ? "photos" : "days";
  caps(ctx, `${posts.length} of ${p.weekly ? posts.length : series.total_days} ${unit}`, side, fy, 18);
  ctx.fillStyle = c.ink;
  caps(ctx, "Tickbox", W - side, fy, 18, "right");

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.92),
  );
}
