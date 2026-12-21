/**
 * Dates are stored in UTC. The booking rules (opening hours, "same day")
 * use the local time of the campus, which is a fixed offset (WIB = UTC+7,
 * no daylight saving), so a simple shift is enough.
 */

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** The same instant shifted so that its UTC fields show local time. */
function shift(date: Date, offsetMinutes: number) {
  return new Date(date.getTime() + offsetMinutes * MINUTE);
}

/** Local calendar date, e.g. "2026-12-22". */
export function localDateKey(date: Date, offsetMinutes: number): string {
  return shift(date, offsetMinutes).toISOString().slice(0, 10);
}

/** Minutes since local midnight (0 .. 1439). */
export function localMinutesOfDay(date: Date, offsetMinutes: number): number {
  const local = shift(date, offsetMinutes);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** The UTC instant of local midnight of the day that contains `date`. */
export function startOfLocalDay(date: Date, offsetMinutes: number): Date {
  const key = localDateKey(date, offsetMinutes);
  return new Date(Date.parse(`${key}T00:00:00.000Z`) - offsetMinutes * MINUTE);
}

/** Half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  return aStart < bEnd && bStart < aEnd;
}

/** "Tue, 22 Dec 2026 09:00–11:00 WIB" for e-mails. */
export function formatRange(start: Date, end: Date, offsetMinutes: number) {
  const s = shift(start, offsetMinutes);
  const e = shift(end, offsetMinutes);
  const day = s.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const hm = (d: Date) => d.toISOString().slice(11, 16);
  return `${day} ${hm(s)}–${hm(e)} WIB`;
}
