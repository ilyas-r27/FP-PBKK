import { BookingStatus } from "./types";

/** The campus time zone. All times are shown and entered in WIB. */
export const TZ = "Asia/Jakarta";

export function formatDate(iso: string | Date) {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(iso: string | Date) {
  return new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

export function formatRange(start: string, end: string) {
  return `${formatDate(start)}, ${formatTime(start)}–${formatTime(end)}`;
}

export function formatDateTime(iso: string) {
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

/** "2026-12-22" (date part in WIB) */
export function wibDate(iso: string | Date) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
}

/** "09:30" (time part in WIB) */
export function wibTime(iso: string | Date) {
  return formatTime(iso);
}

/** Date + time typed in WIB -> ISO string in UTC for the API. */
export function toIso(date: string, time: string) {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}

/** Adds days to a "YYYY-MM-DD" string. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  PENDING_LECTURER: "Waiting for lecturer",
  PENDING_ADMIN: "Waiting for admin",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
};

export const ROLE_LABEL = { STUDENT: "Student", LECTURER: "Lecturer", ADMIN: "Admin" } as const;

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}
