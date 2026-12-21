import { Booking, User } from "./types";

/*
 * The same rules as the API (booking-state.ts), used only to decide which
 * buttons to show. The API still checks every action.
 */
export const isPending = (b: Booking) => b.status === "PENDING_LECTURER" || b.status === "PENDING_ADMIN";

export const canDecide = (user: User | null, b: Booking) =>
  !!user &&
  ((b.status === "PENDING_LECTURER" && b.supervisorId === user.id) ||
    (b.status === "PENDING_ADMIN" && user.role === "ADMIN"));

export const canEdit = (user: User | null, b: Booking) => !!user && b.requesterId === user.id && isPending(b);

export const canCancel = (user: User | null, b: Booking) =>
  !!user &&
  (b.requesterId === user.id || user.role === "ADMIN") &&
  (isPending(b) || (b.status === "APPROVED" && new Date(b.startAt) > new Date()));

export const canDelete = (user: User | null, b: Booking) =>
  !!user &&
  (user.role === "ADMIN" || (b.requesterId === user.id && (b.status === "REJECTED" || b.status === "CANCELLED")));
