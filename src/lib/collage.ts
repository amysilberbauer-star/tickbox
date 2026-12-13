import { dateRange } from "./dates";
import { signPhotos } from "./photos";
import { seriesProgress } from "./progress";
import type { Post, Series } from "./types";

/** Builds a shareable collage image of every photo in a series. */
export async function buildCollage(series: Series, posts: Post[]): Promise<Blob> {
  const urls = await signPhotos(posts.map((p) => p.photo_path));
  const images = await Promise.all(
    posts.map(
      (p) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = urls[p.photo_path];
        }),
    ),
  );

  const p = seriesProgress(series, posts);
  const unit = p.weekly ? "week" : "day";
  const graceUsed = Math.min(p.missed, series.grace_days);
  const stats: [string, string][] = [
    [String(posts.length), posts.length === 1 ? "photo" : "photos"],
    [String(p.bestStreak), `${unit} streak`],
    [`${graceUsed}/${series.grace_days}`, `grace ${unit}${series.grace_days === 1 ? "" : "s"} used`],
  ];
  const first = posts[0]?.local_date;
  const last = posts[posts.length - 1]?.local_date;

  const cols = posts.length <= 4 ? 2 : posts.length <= 9 ? 3 : posts.length <= 16 ? 4 : posts.length <= 30 ? 5 : 6;
  const rows = Math.ceil(posts.length / cols);
  const W = 1080;
  const pad = 48;
  const gap = 12;
  const tileW = (W - pad * 2 - gap * (cols - 1)) / cols;
  const tileH = tileW * (4 / 3);

  const canvas = document.createElement("canvas");
  const ctx0 = canvas.getContext("2d")!;
  const reasonLines = series.reason ? wrap(ctx0, `“${series.reason}”`, W - pad * 2, "italic 500 30px Inter, system-ui, sans-serif") : [];
  const headerH = 250;
  const statsY = headerH;
  const statsH = 150;
  const gridY = statsY + statsH + 32;
  const gridH = rows * tileH + (rows - 1) * gap;
  const reasonY = gridY + gridH + 36;
  const H = reasonY + reasonLines.length * 42 + (reasonLines.length ? 24 : 0) + 90;

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";

  // Header: tick badge, "Series complete", name and dates.
  ctx.fillStyle = "#7dd87f";
  ctx.beginPath();
  ctx.roundRect(pad, 52, 64, 64, 18);
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(pad + 17, 85);
  ctx.lineTo(pad + 28, 96);
  ctx.lineTo(pad + 48, 72);
  ctx.stroke();
  ctx.fillStyle = "#7dd87f";
  ctx.font = "700 30px Inter, system-ui, sans-serif";
  ctx.fillText("SERIES COMPLETE", pad + 84, 70);
  ctx.fillStyle = "#fff";
  ctx.font = "700 64px Inter, system-ui, sans-serif";
  ctx.fillText(fit(ctx, series.name, W - pad * 2), pad, 140);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 28px Inter, system-ui, sans-serif";
  const sub = `${p.weekly ? `${series.per_week}× a week` : `${series.total_days} ${series.total_days === 1 ? "day" : "days"}`}${first && last ? ` · ${dateRange(first, last)}` : ""}`;
  ctx.fillText(sub, pad, 214);

  // Stats row.
  const statW = (W - pad * 2 - gap * 2) / 3;
  stats.forEach(([value, label], i) => {
    const x = pad + i * (statW + gap);
    ctx.fillStyle = "#141414";
    ctx.beginPath();
    ctx.roundRect(x, statsY + 16, statW, statsH - 16, 24);
    ctx.fill();
    ctx.strokeStyle = "#262626";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#7dd87f";
    ctx.font = "800 52px Inter, system-ui, sans-serif";
    ctx.fillText(value, x + statW / 2, statsY + 36);
    ctx.fillStyle = "#9a9a9a";
    ctx.font = "500 24px Inter, system-ui, sans-serif";
    ctx.fillText(label, x + statW / 2, statsY + 100);
    ctx.textAlign = "left";
  });

  // Photo grid.
  images.forEach((img, i) => {
    const x = pad + (i % cols) * (tileW + gap);
    const y = gridY + Math.floor(i / cols) * (tileH + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, tileW, tileH, 18);
    ctx.clip();
    ctx.fillStyle = "#1c1c1c";
    ctx.fillRect(x, y, tileW, tileH);
    if (img) ctx.drawImage(img, x, y, tileW, tileH);
    ctx.restore();
  });

  // Reason.
  ctx.fillStyle = "#fff";
  ctx.font = "italic 500 30px Inter, system-ui, sans-serif";
  reasonLines.forEach((line, i) => ctx.fillText(line, pad, reasonY + i * 42));

  // Footer.
  ctx.fillStyle = "#7dd87f";
  ctx.font = "700 30px Inter, system-ui, sans-serif";
  ctx.fillText("tickbox", pad, H - 66);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 24px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("One photo a day", W - pad, H - 62);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.9),
  );
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, font: string) {
  ctx.font = font;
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
