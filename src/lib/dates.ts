export function startOfLocalDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Local calendar date key (`YYYY-MM-DD`), never UTC-shifted. */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function addDays(date: Date, amount: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

/** Whole local calendar days between two dates (positive when `b` is later). */
export function calendarDaysBetween(a: Date, b: Date): number {
  const diff = startOfLocalDay(b).getTime() - startOfLocalDay(a).getTime();
  return Math.round(diff / 86_400_000);
}

export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, calendarDaysBetween(new Date(iso), now));
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return localDateKey(a) === localDateKey(b);
}

export function isToday(iso: string | null | undefined, now: Date = new Date()): boolean {
  if (!iso) return false;
  return isSameLocalDay(new Date(iso), now);
}

const weekdayDateFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const longDateFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  year: "numeric",
  month: "short",
  day: "numeric",
});

/** "Wednesday, Dec 23" */
export function formatWeekdayDate(date: Date = new Date()): string {
  return weekdayDateFormatter.format(date);
}

/** "Dec 23" */
export function formatShortDate(date: Date | string = new Date()): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return shortDateFormatter.format(value);
}

/** "Tue, Dec 23, 2026" */
export function formatLongDate(date: Date | string = new Date()): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return longDateFormatter.format(value);
}

/** Today / Yesterday / "3 days ago" / "Dec 20" for older dates. */
export function formatRelativeDay(
  iso: string | null | undefined,
  now: Date = new Date()
): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  const days = calendarDaysBetween(date, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return formatShortDate(date);
}

/** "Never" / "Today" / "Yesterday" / "3 days ago" / "Dec 20". */
export function formatLastWorn(
  iso: string | null | undefined,
  now: Date = new Date()
): string {
  if (!iso) return "Never";
  return formatRelativeDay(iso, now);
}

export function greetingForDate(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** ISO timestamp `days` ago (keeps the current time of day). */
export function daysAgoIso(days: number, now: Date = new Date()): string {
  const copy = new Date(now);
  copy.setDate(copy.getDate() - days);
  return copy.toISOString();
}

export function startOfDayIso(daysFromToday: number, now: Date = new Date()): string {
  const copy = startOfLocalDay(now);
  copy.setDate(copy.getDate() + daysFromToday);
  copy.setHours(12, 0, 0, 0);
  return copy.toISOString();
}
