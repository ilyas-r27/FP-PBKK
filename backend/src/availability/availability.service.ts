import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BLOCKING_STATUSES } from '../common/enums';
import { formatRange } from '../common/time';
import { RulesService } from '../config/rules.service';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { clipToWindow, maxConcurrent } from './max-concurrent';

export interface EquipmentRequest {
  equipmentId: string;
  quantity: number;
}

/**
 * Answers "is it free?" for rooms and equipment. Every method takes an
 * optional transaction client, so the check and the write that depends on
 * it can run in the same transaction.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private prisma: PrismaService,
    private rules: RulesService,
  ) {}

  /** 409 if an approved booking of the room overlaps [start, end). */
  async assertRoomFree(
    roomId: string,
    start: Date,
    end: Date,
    excludeBookingIds: string[] = [],
    db: Tx | PrismaService = this.prisma,
  ) {
    const clash = await db.booking.findFirst({
      where: {
        roomId,
        id: { notIn: excludeBookingIds },
        status: { in: BLOCKING_STATUSES },
        // overlap of [start, end) and [b.startAt, b.endAt)
        startAt: { lt: end },
        endAt: { gt: start },
      },
      orderBy: { startAt: 'asc' },
    });
    if (clash) {
      throw new ConflictException(
        `The room is already booked (${clash.code}, ${formatRange(clash.startAt, clash.endAt, this.rules.offsetMinutes)})`,
      );
    }
  }

  /**
   * How many units of each equipment are free during [start, end):
   * total - (largest number in use at the same moment by approved bookings).
   */
  async equipmentAvailability(
    start: Date,
    end: Date,
    equipmentIds?: string[],
    excludeBookingIds: string[] = [],
    db: Tx | PrismaService = this.prisma,
  ) {
    const equipment = await db.equipment.findMany({
      where: { ...(equipmentIds && { id: { in: equipmentIds } }) },
      orderBy: { name: 'asc' },
      include: {
        bookings: {
          where: {
            booking: {
              id: { notIn: excludeBookingIds },
              status: { in: BLOCKING_STATUSES },
              startAt: { lt: end },
              endAt: { gt: start },
            },
          },
          include: { booking: { select: { startAt: true, endAt: true } } },
        },
      },
    });

    return equipment.map((item) => {
      const usages = item.bookings.map((b) => ({
        start: b.booking.startAt,
        end: b.booking.endAt,
        quantity: b.quantity,
      }));
      const inUse = maxConcurrent(clipToWindow(usages, start, end));
      return {
        id: item.id,
        name: item.name,
        isActive: item.isActive,
        totalQuantity: item.totalQuantity,
        inUse,
        available: item.isActive ? Math.max(0, item.totalQuantity - inUse) : 0,
      };
    });
  }

  /** 404 for unknown equipment, 409 if any requested quantity is not free. */
  async assertEquipmentAvailable(
    requests: EquipmentRequest[],
    start: Date,
    end: Date,
    excludeBookingIds: string[] = [],
    db: Tx | PrismaService = this.prisma,
  ) {
    if (requests.length === 0) return;
    const ids = requests.map((r) => r.equipmentId);
    const availability = await this.equipmentAvailability(
      start,
      end,
      ids,
      excludeBookingIds,
      db,
    );

    const shortages: string[] = [];
    for (const request of requests) {
      const item = availability.find((a) => a.id === request.equipmentId);
      if (!item)
        throw new NotFoundException(
          `Equipment ${request.equipmentId} not found`,
        );
      if (request.quantity > item.available) {
        shortages.push(
          `${item.name}: ${item.available} available, ${request.quantity} requested`,
        );
      }
    }
    if (shortages.length > 0) {
      throw new ConflictException(
        `Not enough equipment (${shortages.join('; ')})`,
      );
    }
  }
}
