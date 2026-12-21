import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AuthUser } from '../common/current-user';
import { BookingStatus, PENDING_STATUSES, Role } from '../common/enums';

/**
 * The booking life cycle (state machine):
 *
 *   student:   PENDING_LECTURER --approve--> PENDING_ADMIN --approve--> APPROVED --(time passes)--> COMPLETED
 *   lecturer:                                PENDING_ADMIN --approve--> APPROVED
 *   admin:                                                              APPROVED (created directly)
 *
 *   any PENDING_*  --reject-->  REJECTED
 *   any PENDING_* or APPROVED (not started)  --cancel-->  CANCELLED
 */

/** The first status of a new (or edited) booking, by the requester's role. */
export function initialStatus(role: string): BookingStatus {
  if (role === Role.ADMIN) return BookingStatus.APPROVED;
  if (role === Role.LECTURER) return BookingStatus.PENDING_ADMIN;
  return BookingStatus.PENDING_LECTURER;
}

/** The status after an approval of the current step. */
export function nextStatusOnApprove(status: string): BookingStatus {
  if (status === BookingStatus.PENDING_LECTURER)
    return BookingStatus.PENDING_ADMIN;
  return BookingStatus.APPROVED;
}

interface DecisionTarget {
  status: string;
  supervisorId: string | null;
}

/**
 * May this user approve/reject the booking now?
 * - step 1 (PENDING_LECTURER): only the lecturer the student chose;
 * - step 2 (PENDING_ADMIN): only an admin.
 * 403 for people who have no say, 409 if the booking is not waiting.
 */
export function assertCanDecide(user: AuthUser, booking: DecisionTarget) {
  const isSupervisor = booking.supervisorId === user.id;
  if (user.role !== Role.ADMIN && !isSupervisor) {
    throw new ForbiddenException('You cannot decide on this booking');
  }
  if (!PENDING_STATUSES.includes(booking.status as BookingStatus)) {
    throw new ConflictException(
      `The booking is ${booking.status} and is not waiting for a decision`,
    );
  }
  if (booking.status === BookingStatus.PENDING_LECTURER && !isSupervisor) {
    throw new ForbiddenException(
      'This step must be decided by the supervising lecturer',
    );
  }
  if (
    booking.status === BookingStatus.PENDING_ADMIN &&
    user.role !== Role.ADMIN
  ) {
    throw new ForbiddenException('This step must be decided by an admin');
  }
}

/** The requester (or an admin) may cancel pending bookings and approved ones that have not started. */
export function assertCanCancel(
  user: AuthUser,
  booking: { status: string; requesterId: string; startAt: Date },
  now: Date,
) {
  if (booking.requesterId !== user.id && user.role !== Role.ADMIN) {
    throw new ForbiddenException('You can only cancel your own bookings');
  }
  const cancellable = [...PENDING_STATUSES, BookingStatus.APPROVED] as string[];
  if (!cancellable.includes(booking.status)) {
    throw new ConflictException(
      `A ${booking.status} booking cannot be cancelled`,
    );
  }
  if (booking.status === BookingStatus.APPROVED && booking.startAt <= now) {
    throw new ConflictException('The booking has already started');
  }
}
