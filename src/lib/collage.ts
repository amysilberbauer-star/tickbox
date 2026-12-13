import { signPhotos } from "./photos";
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

  const cols = posts.length <= 4 ? 2 : posts.length <= 9 ? 3 : posts.length <= 16 ? 4 : 5;
  const rows = Math.ceil(posts.length / cols);
  const W = 1080;
  const pad = 24;
  const gap = 12;
  const tileW = (W - pad * 2 - gap * (cols - 1)) / cols;
  const tileH = tileW * (4 / 3);
  const headerH = 150;
  const H = headerH + rows * tileH + (rows - 1) * gap + pad + 80;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#fff";
  ctx.font = "700 52px Inter, system-ui, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(series.name, pad, 40);
  ctx.fillStyle = "#7dd87f";
  ctx.font = "600 32px Inter, system-ui, sans-serif";
  ctx.fillText(`${posts.length}/${series.total_days} days done`, pad, 104);

  images.forEach((img, i) => {
    const x = pad + (i % cols) * (tileW + gap);
    const y = headerH + Math.floor(i / cols) * (tileH + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, tileW, tileH, 18);
    ctx.clip();
    ctx.fillStyle = "#1c1c1c";
    ctx.fillRect(x, y, tileW, tileH);
    if (img) ctx.drawImage(img, x, y, tileW, tileH);
    ctx.restore();
  });

  ctx.fillStyle = "#9a9a9a";
  ctx.font = "500 28px Inter, system-ui, sans-serif";
  ctx.fillText("tickbox", pad, H - 60);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not build collage"))), "image/jpeg", 0.9),
  );
}
