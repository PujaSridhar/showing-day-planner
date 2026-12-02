/**
 * Everything here works in Toronto wall-clock time, as plain strings ("2026-12-04", hour 14).
 * Open-Meteo is asked for timezone=America/Toronto, so its times are already local.
 * Keeping them as strings (not JS Dates) means the browser's own time zone can never
 * shift a slot: an agent in Toronto and a reviewer in India see the same "2 PM".
 */
export const TZ = "America/Toronto";

export type LocalNow = { date: string; hour: number; minute: number };

export function torontoNow(now: Date = new Date()): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** Adds days to a YYYY-MM-DD date without involving any time zone. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const isIsoDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

/** "Thu, Dec 4" */
export function formatDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** 14 -> "2 PM", 12 -> "12 PM" */
export function formatHour(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${hour < 12 ? "AM" : "PM"}`;
}

/** "16:43" -> "4:43 PM" */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "2026-12-04T16:43" -> minutes after midnight (local). */
export function minutesOfDay(localIso: string): number {
  const [h, m] = localIso.slice(11, 16).split(":").map(Number);
  return h * 60 + m;
}
