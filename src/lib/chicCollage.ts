import { dateRange } from "./dates";
import { signPhotos } from "./photos";
import { seriesProgress } from "./progress";
import type { Post, Series } from "./types";

export type CollageTheme = "cream" | "black";
export type CollageFormat = "post" | "story";

const THEMES = {
  cream: { bg: "#f3efe8", ink: "#1b1a18", soft: "#8a847a", line: "#d9d3c8", tile: "#e4ded4" },
  black: { bg: "#0b0b0b", ink: "#f3efe8", soft: "#8f8a82", line: "#2a2a2a", tile: "#1a1a1a" },
};
const SERIF = '"Cormorant Garamond", "Cormorant", Georgia, serif';
const SANS = "Inter, system-ui, sans-serif";

let fontsReady: Promise<void> | null = null;
function loadFonts() {
  fontsReady ??= (async () => {
    try {
      const faces = [
        new FontFace("Cormorant Garamond", "url(/fonts/cormorant-garamond-latin-500-normal.woff2)", { weight: "500", style: "normal" }),
        new FontFace("Cormorant Garamond", "url(/fonts/cormorant-garamond-latin-500-italic.woff2)", { weight: "500", style: "italic" }),
      ];
      await Promise.all(faces.map((f) => f.load()));
      faces.forEach((f) => document.fonts.add(f));
    } catch {
      /* falls back to Georgia */
    }
  })();
  return fontsReady;
}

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
  ctx.font = `500 ${size}px ${SANS}`;
  ctx.letterSpacing = `${size * 0.28}px`;
  const t = text.toUpperCase();
  const w = ctx.measureText(t).width;
  const sx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  ctx.textAlign = "left";
  ctx.fillText(t, sx, y);
  ctx.letterSpacing = "0px";
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, start: number, style: string) {
  let size = start;
  ctx.font = `${style} ${size}px ${SERIF}`;
  while (size > 40 && ctx.measureText(text).width > max) {
    size -= 4;
    ctx.font = `${style} ${size}px ${SERIF}`;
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
  return lines.slice(0, 2);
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
 * Editorial-style collage: lots of space, a serif title, a quiet grid and
 * subtle branding. "post" is a 4:5 square-ish image, "story" is 9:16.
 */
export async function buildChicCollage(
  series: Series,
  posts: Post[],
  format: CollageFormat,
  theme: CollageTheme = "cream",
): Promise<Blob> {
  const [urls] = await Promise.all([signPhotos(posts.map((p) => p.photo_path)), loadFonts()]);
  const images = await loadImages(
    posts.map((p) => p.photo_path),
    urls,
  );
  const c = THEMES[theme];
  const p = seriesProgress(series, posts);
  const first = posts[0]?.local_date;
  const last = posts[posts.length - 1]?.local_date;

  const W = 1080;
  const H = format === "story" ? 1920 : 1350;
  // Stories keep text clear of the app's buttons at the top and bottom.
  const top = format === "story" ? 250 : 96;
  const bottom = format === "story" ? 290 : 84;
  const side = format === "story" ? 96 : 88;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  // Kicker.
  ctx.fillStyle = c.soft;
  const kicker = p.weekly ? `${series.per_week}× a week` : `${series.total_days} days`;
  caps(ctx, `${kicker}  ·  complete`, W / 2, top + 20, 20, "center");

  // Title.
  ctx.fillStyle = c.ink;
  const titleSize = fitFont(ctx, series.name, W - side * 2, format === "story" ? 118 : 96, "italic 500");
  ctx.textAlign = "center";
  ctx.fillText(series.name, W / 2, top + 40 + titleSize);

  // Dates under a hairline.
  let y = top + 40 + titleSize + 44;
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 40, y);
  ctx.lineTo(W / 2 + 40, y);
  ctx.stroke();
  y += 46;
  ctx.fillStyle = c.soft;
  ctx.font = `500 32px ${SERIF}`;
  ctx.textAlign = "center";
  if (first && last) ctx.fillText(dateRange(first, last).replace("–", " — "), W / 2, y);
  y += 56;

  // Reason as a quiet italic line at the bottom.
  ctx.font = `italic 500 ${format === "story" ? 40 : 34}px ${SERIF}`;
  const quote = series.reason ? wrap(ctx, `“${series.reason}”`, W - side * 2) : [];
  const lineH = format === "story" ? 52 : 44;
  const footerH = 70 + (quote.length ? quote.length * lineH + 40 : 0);

  // Grid.
  const gap = format === "story" ? 10 : 8;
  const areaW = W - side * 2;
  const areaH = H - bottom - footerH - y - 30;
  const g = layout(posts.length, areaW, areaH, gap);
  const gridW = g.cols * g.tileW + gap * (g.cols - 1);
  const gridH = g.rows * g.tileH + gap * (g.rows - 1);
  const gx = (W - gridW) / 2;
  const gy = y + (areaH - gridH) / 2;
  images.forEach((img, i) => {
    const x = gx + (i % g.cols) * (g.tileW + gap);
    const ty = gy + Math.floor(i / g.cols) * (g.tileH + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, ty, g.tileW, g.tileH, 3);
    ctx.clip();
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
    ctx.restore();
  });

  // Footer.
  let fy = H - bottom - footerH + 40;
  ctx.fillStyle = c.ink;
  ctx.font = `italic 500 ${format === "story" ? 40 : 34}px ${SERIF}`;
  ctx.textAlign = "center";
  quote.forEach((l) => {
    fy += lineH;
    ctx.fillText(l, W / 2, fy);
  });
  if (quote.length) fy += 40;
  ctx.fillStyle = c.soft;
  caps(ctx, `${posts.length} of ${series.total_days}  ·  tickbox`, W / 2, H - bottom, 18, "center");
  void fy;

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.92),
  );
}
