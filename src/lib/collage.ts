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

/** Opens the phone's share sheet with the image, or downloads it on a computer. */
export async function shareImage(blob: Blob, name: string, text: string) {
  const file = new File([blob], `${name.replace(/\W+/g, "-").toLowerCase()}-tickbox.jpg`, { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name, text });
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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

/** One image with every member's photos from a group challenge, a row per person. */
export async function buildGroupCollage(
  name: string,
  subtitle: string,
  members: { name: string; done: number; total: number; posts: Post[] }[],
): Promise<Blob> {
  const urls = await signPhotos(members.flatMap((m) => m.posts.map((p) => p.photo_path)));
  const images = await Promise.all(members.map((m) => loadImages(m.posts.map((p) => p.photo_path), urls)));

  const W = 1080;
  const pad = 48;
  const gap = 8;
  const most = Math.max(1, ...members.map((m) => m.posts.length));
  const cols = most <= 5 ? 5 : most <= 7 ? 7 : most <= 10 ? 10 : 10;
  const tileW = (W - pad * 2 - gap * (cols - 1)) / cols;
  const tileH = tileW * (4 / 3);
  const headerH = 250;
  const nameH = 64;
  const blockH = (m: { posts: Post[] }) => nameH + Math.max(1, Math.ceil(m.posts.length / cols)) * (tileH + gap) + 28;
  const H = headerH + members.reduce((h, m) => h + blockH(m), 0) + 90;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";

  ctx.fillStyle = "#7dd87f";
  ctx.font = "700 30px Inter, system-ui, sans-serif";
  ctx.fillText("💪 GROUP CHALLENGE", pad, 60);
  ctx.fillStyle = "#fff";
  ctx.font = "700 64px Inter, system-ui, sans-serif";
  ctx.fillText(fit(ctx, name, W - pad * 2), pad, 110);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 28px Inter, system-ui, sans-serif";
  ctx.fillText(subtitle, pad, 190);

  let y = headerH;
  members.forEach((m, mi) => {
    ctx.fillStyle = "#fff";
    ctx.font = "700 34px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(fit(ctx, m.name, W - pad * 2 - 200), pad, y + 10);
    ctx.fillStyle = m.done >= m.total ? "#7dd87f" : "#9a9a9a";
    ctx.font = "700 30px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${m.done}/${m.total}${m.done >= m.total ? " ✓" : ""}`, W - pad, y + 14);
    ctx.textAlign = "left";
    const top = y + nameH;
    if (!m.posts.length) {
      ctx.fillStyle = "#141414";
      ctx.beginPath();
      ctx.roundRect(pad, top, W - pad * 2, tileH, 14);
      ctx.fill();
    }
    images[mi].forEach((img, i) => {
      const x = pad + (i % cols) * (tileW + gap);
      const ty = top + Math.floor(i / cols) * (tileH + gap);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, ty, tileW, tileH, 12);
      ctx.clip();
      ctx.fillStyle = "#1c1c1c";
      ctx.fillRect(x, ty, tileW, tileH);
      if (img) ctx.drawImage(img, x, ty, tileW, tileH);
      ctx.restore();
    });
    y += blockH(m);
  });

  ctx.fillStyle = "#7dd87f";
  ctx.font = "700 30px Inter, system-ui, sans-serif";
  ctx.fillText("tickbox", pad, H - 66);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 24px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("One photo a day, together", W - pad, H - 62);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.9),
  );
}

/**
 * A 9:16 (1080×1920) version for Instagram and other stories. Everything
 * important sits inside the middle area, clear of the story app's buttons at
 * the top and bottom. The grid shrinks to fit however many photos there are.
 */
export async function buildStoryCollage(series: Series, posts: Post[]): Promise<Blob> {
  const urls = await signPhotos(posts.map((p) => p.photo_path));
  const images = await loadImages(
    posts.map((p) => p.photo_path),
    urls,
  );
  const p = seriesProgress(series, posts);
  const unit = p.weekly ? "week" : "day";
  const graceUsed = Math.min(p.missed, series.grace_days);
  const first = posts[0]?.local_date;
  const last = posts[posts.length - 1]?.local_date;

  const W = 1080;
  const H = 1920;
  const pad = 64;
  const safeTop = 240;
  const safeBottom = 300;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";

  // Header.
  let y = safeTop;
  ctx.fillStyle = "#7dd87f";
  ctx.font = "700 30px Inter, system-ui, sans-serif";
  ctx.fillText("SERIES COMPLETE ✓", pad, y);
  ctx.fillStyle = "#fff";
  ctx.font = "800 72px Inter, system-ui, sans-serif";
  ctx.fillText(fit(ctx, series.name, W - pad * 2), pad, y + 44);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 30px Inter, system-ui, sans-serif";
  ctx.fillText(
    `${posts.length} ${posts.length === 1 ? "photo" : "photos"} · ${p.bestStreak} ${unit} streak · ${graceUsed}/${series.grace_days} grace`,
    pad,
    y + 132,
  );
  if (first && last) {
    ctx.fillText(dateRange(first, last), pad, y + 174);
  }
  y += 240;

  // Grid that fits the space left.
  const footer = 110;
  const areaW = W - pad * 2;
  const areaH = H - safeBottom - footer - y;
  const gap = 8;
  let cols = 1;
  for (cols = 1; cols <= 12; cols++) {
    const tw = (areaW - gap * (cols - 1)) / cols;
    const rows = Math.ceil(Math.max(posts.length, 1) / cols);
    if (rows * tw * (4 / 3) + gap * (rows - 1) <= areaH) break;
  }
  const tileW = (areaW - gap * (cols - 1)) / cols;
  const tileH = tileW * (4 / 3);
  const rows = Math.ceil(Math.max(posts.length, 1) / cols);
  const gridH = rows * tileH + gap * (rows - 1);
  const top = y + (areaH - gridH) / 2;
  images.forEach((img, i) => {
    const x = pad + (i % cols) * (tileW + gap);
    const ty = top + Math.floor(i / cols) * (tileH + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, ty, tileW, tileH, Math.min(16, tileW / 8));
    ctx.clip();
    ctx.fillStyle = "#1c1c1c";
    ctx.fillRect(x, ty, tileW, tileH);
    if (img) ctx.drawImage(img, x, ty, tileW, tileH);
    ctx.restore();
  });

  // Footer: tick badge and name.
  const fy = H - safeBottom - 70;
  ctx.fillStyle = "#7dd87f";
  ctx.beginPath();
  ctx.roundRect(pad, fy, 56, 56, 16);
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(pad + 15, fy + 29);
  ctx.lineTo(pad + 25, fy + 39);
  ctx.lineTo(pad + 42, fy + 19);
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "700 36px Inter, system-ui, sans-serif";
  ctx.fillText("tickbox", pad + 74, fy + 8);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 26px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("One photo a day", W - pad, fy + 16);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.9),
  );
}
