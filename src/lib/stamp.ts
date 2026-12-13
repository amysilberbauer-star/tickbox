import { stampText } from "./dates";

export const PHOTO_W = 1080;
export const PHOTO_H = 1440;

/**
 * Grabs the current camera frame as a 3:4 portrait photo and burns the date
 * stamp into the bottom-left corner, as in the mockup.
 */
export async function captureStampedPhoto(video: HTMLVideoElement, mirror: boolean): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext("2d")!;

  // Crop the video to fill 3:4 (like object-fit: cover).
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const target = PHOTO_W / PHOTO_H;
  let sw = vw;
  let sh = vh;
  if (vw / vh > target) sw = vh * target;
  else sh = vw / target;
  const sx = (vw - sw) / 2;
  const sy = (vh - sh) / 2;

  ctx.save();
  if (mirror) {
    ctx.translate(PHOTO_W, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  ctx.restore();

  drawStamp(ctx, stampText());

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not save photo"))), "image/jpeg", 0.85),
  );
}

function drawStamp(ctx: CanvasRenderingContext2D, text: string) {
  const font = 34;
  ctx.font = `600 ${font}px Inter, system-ui, sans-serif`;
  const padX = 28;
  const dot = 14;
  const gap = 16;
  const w = padX * 2 + dot + gap + ctx.measureText(text).width;
  const h = 72;
  const x = 40;
  const y = PHOTO_H - h - 40;

  ctx.fillStyle = "rgba(0,0,0,0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();

  ctx.fillStyle = "#7dd87f";
  ctx.beginPath();
  ctx.arc(x + padX + dot / 2, y + h / 2, dot / 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX + dot + gap, y + h / 2 + 1);
}
