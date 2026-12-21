import { Injectable } from '@nestjs/common';
import { BookingStatus } from '../common/enums';
import { DAY, localDateKey, startOfLocalDay } from '../common/time';
import { RulesService } from '../config/rules.service';
import { PrismaService } from '../prisma/prisma.service';

/** Bookings that really used (or will use) a room. */
const USED = [BookingStatus.APPROVED, BookingStatus.COMPLETED];

@Injectable()
export class DashboardService {
  constructor(
    private prisma: PrismaService,
    private rules: RulesService,
  ) {}

  /**
   * Statistics for the last 7 or 30 days (today included), by local day.
   * The bookings of the period are loaded once and aggregated in code,
   * which keeps each number easy to follow.
   */
  async summary(period: 'week' | 'month', now = new Date()) {
    const days = period === 'month' ? 30 : 7;
    const offset = this.rules.offsetMinutes;
    const from = new Date(
      startOfLocalDay(now, offset).getTime() - (days - 1) * DAY,
    );
    const to = new Date(from.getTime() + days * DAY);

    const [bookings, rooms, pendingAdmin, pendingLecturer] = await Promise.all([
      this.prisma.booking.findMany({
        where: { startAt: { gte: from, lt: to } },
        include: { room: true, equipment: { include: { equipment: true } } },
      }),
      this.prisma.room.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.booking.count({
        where: { status: BookingStatus.PENDING_ADMIN },
      }),
      this.prisma.booking.count({
        where: { status: BookingStatus.PENDING_LECTURER },
      }),
    ]);

    // 1. bookings per status
    const byStatus: Record<string, number> = {};
    for (const status of Object.values(BookingStatus)) byStatus[status] = 0;
    for (const b of bookings)
      byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;

    const used = bookings.filter((b) => (USED as string[]).includes(b.status));

    // 2. utilisation = booked minutes / opening minutes of the period
    const openMinutes = days * this.rules.openMinutesPerDay;
    const minutesByRoom = new Map<string, number>();
    for (const b of used) {
      const minutes = (b.endAt.getTime() - b.startAt.getTime()) / 60_000;
      minutesByRoom.set(b.roomId, (minutesByRoom.get(b.roomId) ?? 0) + minutes);
    }
    const utilization = rooms.map((room) => {
      const bookedMinutes = minutesByRoom.get(room.id) ?? 0;
      return {
        roomId: room.id,
        code: room.code,
        name: room.name,
        bookedHours: round(bookedMinutes / 60),
        percent: round((bookedMinutes / openMinutes) * 100),
      };
    });

    // 3. most used rooms (by number of bookings)
    const countByRoom = new Map<
      string,
      { code: string; name: string; count: number }
    >();
    for (const b of used) {
      const entry = countByRoom.get(b.roomId) ?? {
        code: b.room.code,
        name: b.room.name,
        count: 0,
      };
      entry.count++;
      countByRoom.set(b.roomId, entry);
    }
    const topRooms = [...countByRoom.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // 4. most used equipment (by units)
    const units = new Map<string, { name: string; quantity: number }>();
    for (const b of used) {
      for (const e of b.equipment) {
        const entry = units.get(e.equipmentId) ?? {
          name: e.equipment.name,
          quantity: 0,
        };
        entry.quantity += e.quantity;
        units.set(e.equipmentId, entry);
      }
    }
    const topEquipment = [...units.values()]
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    // 5. bookings per local day, every day present (also the empty ones)
    const perDay = Array.from({ length: days }, (_, i) => ({
      date: localDateKey(new Date(from.getTime() + i * DAY), offset),
      total: 0,
      approved: 0,
    }));
    const index = new Map(perDay.map((d, i) => [d.date, i]));
    for (const b of bookings) {
      const i = index.get(localDateKey(b.startAt, offset));
      if (i === undefined) continue;
      perDay[i].total++;
      if ((USED as string[]).includes(b.status)) perDay[i].approved++;
    }

    return {
      period: { name: period, from, to, days },
      totals: { bookings: bookings.length, pendingAdmin, pendingLecturer },
      byStatus,
      utilization,
      topRooms,
      topEquipment,
      perDay,
    };
  }
}

const round = (n: number) => Math.round(n * 10) / 10;
