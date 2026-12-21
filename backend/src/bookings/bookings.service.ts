import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import {
  AvailabilityService,
  EquipmentRequest,
} from '../availability/availability.service';
import { AuthUser } from '../common/current-user';
import { BookingStatus, PENDING_STATUSES, Role } from '../common/enums';
import { paginated, skipTake } from '../common/pagination';
import { DAY, localDateKey } from '../common/time';
import { RulesService } from '../config/rules.service';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { assertFileSignature } from '../uploads/file-signature';
import { removeFiles, storedPath, streamFile } from '../uploads/files.util';
import {
  BookingNotificationsService,
  MailBooking,
} from './booking-notifications.service';
import { assertValidTimes } from './booking-rules';
import {
  assertCanCancel,
  assertCanDecide,
  initialStatus,
  nextStatusOnApprove,
} from './booking-state';
import {
  BookingsQueryDto,
  CreateBookingDto,
  EquipmentItemDto,
  UpdateBookingDto,
} from './dto/booking.dto';

/** What every booking response contains (never password hashes). */
export const bookingInclude = {
  room: {
    select: {
      id: true,
      code: true,
      name: true,
      building: true,
      capacity: true,
    },
  },
  requester: {
    select: { id: true, name: true, email: true, nrpNip: true, role: true },
  },
  supervisor: { select: { id: true, name: true, email: true } },
  equipment: { include: { equipment: { select: { id: true, name: true } } } },
} satisfies Prisma.BookingInclude;

type BookingWithRelations = Prisma.BookingGetPayload<{
  include: typeof bookingInclude;
}>;

@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService,
    private availability: AvailabilityService,
    private rules: RulesService,
    private notify: BookingNotificationsService,
  ) {}

  // =========================================================================
  // Create
  // =========================================================================

  async create(
    user: AuthUser,
    dto: CreateBookingDto,
    letter?: Express.Multer.File,
  ) {
    const start = new Date(dto.startAt);
    const end = new Date(dto.endAt);
    const now = new Date();

    const room = await this.activeRoom(dto.roomId);
    this.assertCapacity(dto.attendees, room.capacity);
    const supervisorId = await this.resolveSupervisor(user, dto.supervisorId);
    const equipment = this.normalizeEquipment(dto.equipment);

    if (letter) await assertFileSignature(letter.path);
    else if (user.role === Role.STUDENT) {
      throw new BadRequestException(
        'Students must attach an official letter (PDF)',
      );
    }

    // Weekly repetition: the same time, 7 days later, n times.
    const weeks = dto.repeatWeeks ?? 1;
    if (weeks > this.rules.maxRepeatWeeks) {
      throw new BadRequestException(
        `At most ${this.rules.maxRepeatWeeks} weeks`,
      );
    }
    const occurrences = Array.from({ length: weeks }, (_, i) => ({
      start: new Date(start.getTime() + i * 7 * DAY),
      end: new Date(end.getTime() + i * 7 * DAY),
    }));
    for (const o of occurrences)
      assertValidTimes(o.start, o.end, user.role, now, this.rules);

    const status = initialStatus(user.role);
    const seriesId = weeks > 1 ? randomUUID() : null;

    // Check and write in ONE transaction, so two requests cannot both pass
    // the check and then both take the same slot.
    const { created, autoRejected } = await this.prisma.$transaction(
      async (tx) => {
        for (const o of occurrences) {
          await this.availability.assertRoomFree(
            room.id,
            o.start,
            o.end,
            [],
            tx,
          );
          await this.availability.assertEquipmentAvailable(
            equipment,
            o.start,
            o.end,
            [],
            tx,
          );
        }

        const created: BookingWithRelations[] = [];
        for (const o of occurrences) {
          created.push(
            await tx.booking.create({
              data: {
                code: this.newCode(o.start),
                requesterId: user.id,
                supervisorId,
                roomId: room.id,
                startAt: o.start,
                endAt: o.end,
                purpose: dto.purpose,
                attendees: dto.attendees,
                status,
                letterFileName: letter?.filename ?? null,
                seriesId,
                equipment: { create: equipment },
                history: {
                  create: {
                    actorId: user.id,
                    toStatus: status,
                    note:
                      status === BookingStatus.APPROVED
                        ? 'Created and approved by an admin'
                        : 'Request submitted',
                  },
                },
              },
              include: bookingInclude,
            }),
          );
        }

        // An admin booking is approved at once, so it wins against pending requests.
        const autoRejected: MailBooking[] = [];
        if (status === BookingStatus.APPROVED) {
          for (const booking of created)
            autoRejected.push(...(await this.rejectConflicts(tx, booking)));
        }
        return { created, autoRejected };
      },
    );

    if (status === BookingStatus.APPROVED) {
      for (const booking of created) await this.notify.approved(booking);
    } else {
      await this.notify.submitted(created);
    }
    for (const booking of autoRejected) await this.notify.rejected(booking);

    return created;
  }

  // =========================================================================
  // Read
  // =========================================================================

  async findAll(user: AuthUser, query: BookingsQueryDto) {
    const filters: Prisma.BookingWhereInput[] = [];

    if (query.scope === 'all') {
      if (user.role !== Role.ADMIN)
        throw new ForbiddenException('Only admins can see all bookings');
    } else if (query.scope === 'supervising') {
      filters.push({ supervisorId: user.id });
    } else {
      filters.push({ requesterId: user.id });
    }

    if (query.status?.length) filters.push({ status: { in: query.status } });
    if (query.roomId) filters.push({ roomId: query.roomId });
    if (query.from) filters.push({ endAt: { gt: new Date(query.from) } });
    if (query.to) filters.push({ startAt: { lt: new Date(query.to) } });
    if (query.q) {
      filters.push({
        OR: [
          { code: { contains: query.q } },
          { purpose: { contains: query.q } },
          { room: { code: { contains: query.q } } },
          { room: { name: { contains: query.q } } },
          { requester: { name: { contains: query.q } } },
        ],
      });
    }

    const where: Prisma.BookingWhereInput = { AND: filters };
    const [bookings, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: [{ [query.sort]: query.order }, { code: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.booking.count({ where }),
    ]);
    return paginated(bookings, total, query);
  }

  /** The queue of requests that wait for THIS user's decision. */
  async approvals(user: AuthUser, query: BookingsQueryDto) {
    const where: Prisma.BookingWhereInput =
      user.role === Role.ADMIN
        ? { status: BookingStatus.PENDING_ADMIN }
        : { status: BookingStatus.PENDING_LECTURER, supervisorId: user.id };

    const [bookings, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: { startAt: 'asc' }, // most urgent first
        ...skipTake(query),
      }),
      this.prisma.booking.count({ where }),
    ]);
    return paginated(bookings, total, query);
  }

  async findOne(user: AuthUser, id: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        ...bookingInclude,
        history: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: { id: true, name: true, role: true } } },
        },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    this.assertCanView(user, booking);
    return booking;
  }

  async letter(user: AuthUser, id: string) {
    const booking = await this.findOne(user, id);
    if (!booking.letterFileName)
      throw new NotFoundException('This booking has no letter');
    return streamFile('letters', booking.letterFileName);
  }

  // =========================================================================
  // Update (edit while pending)
  // =========================================================================

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateBookingDto,
    letter?: Express.Multer.File,
  ) {
    const booking = await this.getOrThrow(id);
    if (booking.requesterId !== user.id) {
      throw new ForbiddenException('You can only edit your own bookings');
    }
    if (!PENDING_STATUSES.includes(booking.status as BookingStatus)) {
      throw new ConflictException(
        `A ${booking.status} booking can no longer be edited`,
      );
    }

    const start = dto.startAt ? new Date(dto.startAt) : booking.startAt;
    const end = dto.endAt ? new Date(dto.endAt) : booking.endAt;
    assertValidTimes(start, end, user.role, new Date(), this.rules);

    const room = dto.roomId ? await this.activeRoom(dto.roomId) : booking.room;
    const attendees = dto.attendees ?? booking.attendees;
    this.assertCapacity(attendees, room.capacity);
    const supervisorId =
      dto.supervisorId !== undefined
        ? await this.resolveSupervisor(user, dto.supervisorId)
        : booking.supervisorId;
    const equipment = dto.equipment
      ? this.normalizeEquipment(dto.equipment)
      : booking.equipment.map((e) => ({
          equipmentId: e.equipmentId,
          quantity: e.quantity,
        }));
    if (letter) await assertFileSignature(letter.path);

    const status = initialStatus(user.role); // the decision starts again
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.availability.assertRoomFree(room.id, start, end, [id], tx);
      await this.availability.assertEquipmentAvailable(
        equipment,
        start,
        end,
        [id],
        tx,
      );
      return tx.booking.update({
        where: { id },
        data: {
          roomId: room.id,
          startAt: start,
          endAt: end,
          purpose: dto.purpose ?? booking.purpose,
          attendees,
          supervisorId,
          status,
          ...(letter && { letterFileName: letter.filename }),
          equipment: { deleteMany: {}, create: equipment },
          history: {
            create: {
              actorId: user.id,
              fromStatus: booking.status,
              toStatus: status,
              note: 'Edited by the requester',
            },
          },
        },
        include: bookingInclude,
      });
    });

    if (letter && booking.letterFileName)
      await this.removeLetterIfUnused(booking.letterFileName);
    await this.notify.updated(updated);
    return updated;
  }

  // =========================================================================
  // State transitions
  // =========================================================================

  async approve(user: AuthUser, id: string, note?: string) {
    const booking = await this.getOrThrow(id);
    assertCanDecide(user, booking);
    const next = nextStatusOnApprove(booking.status);

    if (next === BookingStatus.PENDING_ADMIN) {
      // Step 1 (lecturer): nothing is reserved yet, just move on.
      const updated = await this.transition(
        this.prisma,
        booking,
        next,
        user.id,
        note ?? 'Approved by the lecturer',
      );
      await this.notify.forwardedToAdmin(updated);
      return updated;
    }

    // Final step: check again (something may have been approved since the
    // request was made), approve, and reject the requests that now clash.
    const { updated, autoRejected } = await this.prisma.$transaction(
      async (tx) => {
        const equipment = booking.equipment.map((e) => ({
          equipmentId: e.equipmentId,
          quantity: e.quantity,
        }));
        await this.availability.assertRoomFree(
          booking.roomId,
          booking.startAt,
          booking.endAt,
          [id],
          tx,
        );
        await this.availability.assertEquipmentAvailable(
          equipment,
          booking.startAt,
          booking.endAt,
          [id],
          tx,
        );
        const updated = await this.transition(
          tx,
          booking,
          BookingStatus.APPROVED,
          user.id,
          note ?? 'Approved',
        );
        const autoRejected = await this.rejectConflicts(tx, updated);
        return { updated, autoRejected };
      },
    );

    await this.notify.approved(updated);
    for (const rejected of autoRejected) await this.notify.rejected(rejected);
    return updated;
  }

  async reject(user: AuthUser, id: string, reason: string) {
    const booking = await this.getOrThrow(id);
    assertCanDecide(user, booking);
    const updated = await this.transition(
      this.prisma,
      booking,
      BookingStatus.REJECTED,
      user.id,
      reason,
      {
        rejectionReason: reason,
      },
    );
    await this.notify.rejected(updated);
    return updated;
  }

  async cancel(user: AuthUser, id: string, reason?: string) {
    const booking = await this.getOrThrow(id);
    assertCanCancel(user, booking, new Date());
    const wasApproved = booking.status === BookingStatus.APPROVED;
    const note =
      reason ??
      (booking.requesterId === user.id
        ? 'Cancelled by the requester'
        : 'Cancelled by an admin');
    const updated = await this.transition(
      this.prisma,
      booking,
      BookingStatus.CANCELLED,
      user.id,
      note,
    );
    await this.notify.cancelled(updated, wasApproved);
    return updated;
  }

  /** Requesters may delete their rejected/cancelled bookings; admins any booking. */
  async remove(user: AuthUser, id: string) {
    const booking = await this.getOrThrow(id);
    if (user.role !== Role.ADMIN) {
      if (booking.requesterId !== user.id) {
        throw new ForbiddenException('You can only delete your own bookings');
      }
      const deletable = [
        BookingStatus.REJECTED,
        BookingStatus.CANCELLED,
      ] as string[];
      if (!deletable.includes(booking.status)) {
        throw new ConflictException(
          'Only rejected or cancelled bookings can be deleted; cancel it first',
        );
      }
    }
    await this.prisma.booking.delete({ where: { id } });
    if (booking.letterFileName)
      await this.removeLetterIfUnused(booking.letterFileName);
    return { message: 'Booking deleted' };
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  /**
   * Changes the status and writes the history entry in the same call
   * (inside a transaction when `db` is one).
   */
  private transition(
    db: Tx | PrismaService,
    booking: { id: string; status: string },
    to: BookingStatus,
    actorId: string | null,
    note?: string,
    extra: Prisma.BookingUpdateInput = {},
  ) {
    return db.booking.update({
      where: { id: booking.id },
      data: {
        ...extra,
        status: to,
        history: {
          create: { actorId, fromStatus: booking.status, toStatus: to, note },
        },
      },
      include: bookingInclude,
    });
  }

  /**
   * After `approved` is approved, every pending request that overlaps it
   * and can no longer be served is rejected:
   * - same room -> the room is taken;
   * - other room -> rejected only if its equipment no longer fits.
   */
  private async rejectConflicts(tx: Tx, approved: BookingWithRelations) {
    const candidates = await tx.booking.findMany({
      where: {
        id: { not: approved.id },
        status: { in: PENDING_STATUSES },
        startAt: { lt: approved.endAt },
        endAt: { gt: approved.startAt },
      },
      include: bookingInclude,
      orderBy: { createdAt: 'asc' },
    });

    const rejected: BookingWithRelations[] = [];
    for (const candidate of candidates) {
      let reason: string | null = null;
      if (candidate.roomId === approved.roomId) {
        reason = `the room was given to ${approved.code}`;
      } else if (candidate.equipment.length > 0) {
        try {
          await this.availability.assertEquipmentAvailable(
            candidate.equipment.map((e) => ({
              equipmentId: e.equipmentId,
              quantity: e.quantity,
            })),
            candidate.startAt,
            candidate.endAt,
            [candidate.id],
            tx,
          );
        } catch (error) {
          if (!(error instanceof ConflictException)) throw error;
          reason = `not enough equipment left after ${approved.code} was approved`;
        }
      }
      if (reason) {
        const message = `Automatically rejected: ${reason}`;
        rejected.push(
          await this.transition(
            tx,
            candidate,
            BookingStatus.REJECTED,
            null,
            message,
            {
              rejectionReason: message,
            },
          ),
        );
      }
    }
    return rejected;
  }

  private async getOrThrow(id: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: bookingInclude,
    });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  /** Requester, the chosen lecturer and admins may see a booking. */
  private assertCanView(
    user: AuthUser,
    booking: { requesterId: string; supervisorId: string | null },
  ) {
    if (user.role === Role.ADMIN) return;
    if (booking.requesterId === user.id || booking.supervisorId === user.id)
      return;
    throw new ForbiddenException('You cannot view this booking');
  }

  private async activeRoom(roomId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');
    if (!room.isActive)
      throw new BadRequestException('The room is under maintenance');
    return room;
  }

  private assertCapacity(attendees: number, capacity: number) {
    if (attendees > capacity) {
      throw new BadRequestException(
        `The room holds at most ${capacity} people`,
      );
    }
  }

  /** Students must choose a lecturer; others never have one. */
  private async resolveSupervisor(user: AuthUser, supervisorId?: string) {
    if (user.role !== Role.STUDENT) return null;
    if (!supervisorId)
      throw new BadRequestException(
        'Students must choose a supervising lecturer',
      );
    const lecturer = await this.prisma.user.findUnique({
      where: { id: supervisorId },
    });
    if (!lecturer || lecturer.role !== Role.LECTURER) {
      throw new BadRequestException('The supervisor must be a lecturer');
    }
    return lecturer.id;
  }

  /** One line per equipment; the same item twice is a mistake. */
  private normalizeEquipment(
    items: EquipmentItemDto[] | undefined,
  ): EquipmentRequest[] {
    const list = items ?? [];
    const ids = new Set(list.map((i) => i.equipmentId));
    if (ids.size !== list.length)
      throw new BadRequestException('Each equipment can only be listed once');
    return list.map((i) => ({
      equipmentId: i.equipmentId,
      quantity: i.quantity,
    }));
  }

  /** e.g. BK-20261222-7Q2XF4 (date of the booking + random part). */
  private newCode(start: Date) {
    const date = localDateKey(start, this.rules.offsetMinutes).replace(
      /-/g,
      '',
    );
    const random = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
    return `BK-${date}-${random}`;
  }

  /** A letter is shared by all weeks of a series: delete it only when unused. */
  private async removeLetterIfUnused(fileName: string) {
    const stillUsed = await this.prisma.booking.count({
      where: { letterFileName: fileName },
    });
    if (stillUsed === 0) await removeFiles([storedPath('letters', fileName)]);
  }
}
