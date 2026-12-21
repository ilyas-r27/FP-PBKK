// SQLite has no enum type, so the allowed values are defined here and
// checked with class-validator (@IsIn) and in the services.

export const Role = {
  STUDENT: 'STUDENT',
  LECTURER: 'LECTURER',
  ADMIN: 'ADMIN',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const ROLES = Object.values(Role);

export const BookingStatus = {
  PENDING_LECTURER: 'PENDING_LECTURER', // student request, waiting for the supervisor
  PENDING_ADMIN: 'PENDING_ADMIN', // waiting for the final approval
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED', // approved and already over (set by a scheduled job)
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];
export const BOOKING_STATUSES = Object.values(BookingStatus);

export const PENDING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING_LECTURER,
  BookingStatus.PENDING_ADMIN,
];

/** Statuses that hold the room/equipment: only approved bookings block others. */
export const BLOCKING_STATUSES: BookingStatus[] = [BookingStatus.APPROVED];
