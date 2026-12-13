// Dates are handled as YYYY-MM-DD strings in the series owner's time zone,
// the same way the database does it.

export function todayIn(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(new Date());
  }
}

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function toUtc(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}

export function addDays(d: string, n: number): string {
  return new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "12 Dec" */
export function shortDate(d: string): string {
  const [, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]}`;
}

/** "11–17 Dec" or "28 Nov–4 Dec" */
export function dateRange(a: string, b: string): string {
  if (a === b) return shortDate(a);
  const [, ma, da] = a.split("-").map(Number);
  const [, mb, db] = b.split("-").map(Number);
  if (ma === mb) return `${da}–${db} ${MONTHS[mb - 1]}`;
  return `${da} ${MONTHS[ma - 1]}–${db} ${MONTHS[mb - 1]}`;
}

/** "Sun 13 Dec 2026 · 19:52" for the photo stamp. */
export function stampText(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()} · ${hh}:${mm}`;
}

/** "Starts today", "Starts tomorrow" or "Starts Mon 14 Dec". */
export function startsLabel(start: string, today: string): string {
  const diff = daysBetween(today, start);
  if (diff <= 0) return "Started";
  if (diff === 1) return "Starts tomorrow";
  const [y, m, d] = start.split("-").map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `Starts ${wd} ${d} ${MONTHS[m - 1]}`;
}
