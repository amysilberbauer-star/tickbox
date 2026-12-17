/** Shared formatting for run stats (works on the server and in the app). */

/** Metres to a km figure: 5234 -> "5.2", 12500 -> "12.5", 950 -> "0.95". */
export function formatDistance(metres: number) {
  const km = metres / 1000;
  return km < 1 ? km.toFixed(2) : km.toFixed(1);
}

/** Seconds to "28:14" or "1:02:10". */
export function formatDuration(seconds: number) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Pace per km, "5:26 /km". Empty when it can't be worked out. */
export function formatPace(metres: number, seconds: number) {
  if (!metres || !seconds) return "";
  const per = seconds / (metres / 1000);
  if (!isFinite(per) || per > 60 * 60) return "";
  return `${formatDuration(per)} /km`;
}

/** Google's encoded polyline (what Strava sends for a route) to [lat, lng] points. */
export function decodePolyline(str: string): [number, number][] {
  const points: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < str.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/** An SVG path for a route, fitted inside a size x size box. */
export function routePath(polyline: string, size: number, pad = 3) {
  const pts = decodePolyline(polyline);
  if (pts.length < 2) return "";
  const midLat = (Math.max(...pts.map((p) => p[0])) + Math.min(...pts.map((p) => p[0]))) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  const xy = pts.map(([la, ln]) => [ln * k, -la]);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX || 1e-9;
  const h = Math.max(...ys) - minY || 1e-9;
  const scale = (size - pad * 2) / Math.max(w, h);
  const ox = pad + (size - pad * 2 - w * scale) / 2;
  const oy = pad + (size - pad * 2 - h * scale) / 2;
  // Thin out long routes; a small icon doesn't need every point.
  const step = Math.max(1, Math.floor(xy.length / 150));
  const kept = xy.filter((_, j) => j % step === 0 || j === xy.length - 1);
  return kept.map(([x, y], j) => `${j ? "L" : "M"}${(ox + (x - minX) * scale).toFixed(1)} ${(oy + (y - minY) * scale).toFixed(1)}`).join("");
}
