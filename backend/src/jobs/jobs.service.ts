import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { bookingInclude } from '../bookings/bookings.service';
import { BookingNotificationsService } from '../bookings/booking-notifications.service';
import { BookingStatus, Role } from '../common/enums';
import { DAY } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Scheduled jobs. Each @Cron method only calls a public method that takes
 * `now` as a parameter, so the e2e tests can run a job for any moment
 * without waiting for the clock.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private prisma: PrismaService,
    private notify: BookingNotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async completeJob() {
    await this.completePastBookings(new Date());
  }

  @Cron('*/15 * * * *')
  async reminderJob() {
    await this.sendReminders(new Date());
  }

  @Cron('0 7 * * *', { timeZone: 'Asia/Jakarta' })
  async summaryJob() {
    await this.sendDailySummaries();
  }

  /** APPROVED bookings that are over become COMPLETED (with history). */
  async completePastBookings(now: Date) {
    const past = await this.prisma.booking.findMany({
      where: { status: BookingStatus.APPROVED, endAt: { lte: now } },
      select: { id: true },
    });
    for (const { id } of past) {
      await this.prisma.booking.update({
        where: { id },
        data: {
          status: BookingStatus.COMPLETED,
          history: {
            create: {
              actorId: null,
              fromStatus: BookingStatus.APPROVED,
              toStatus: BookingStatus.COMPLETED,
              note: 'The booking is over',
            },
          },
        },
      });
    }
    if (past.length) this.logger.log(`${past.length} booking(s) completed`);
    return past.length;
  }

  /**
   * One reminder per approved booking that starts within the next 24 hours.
   * reminderSentAt makes sure nobody gets it twice.
   */
  async sendReminders(now: Date) {
    const due = await this.prisma.booking.findMany({
      where: {
        status: BookingStatus.APPROVED,
        reminderSentAt: null,
        startAt: { gt: now, lte: new Date(now.getTime() + DAY) },
      },
      include: bookingInclude,
    });
    for (const booking of due) {
      await this.notify.reminder(booking);
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: { reminderSentAt: now },
      });
    }
    return due.length;
  }

  /** Every morning: admins get the PENDING_ADMIN list, lecturers their own queue. */
  async sendDailySummaries() {
    let sent = 0;
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN },
    });
    const forAdmin = await this.prisma.booking.findMany({
      where: { status: BookingStatus.PENDING_ADMIN },
      include: bookingInclude,
      orderBy: { startAt: 'asc' },
    });
    if (forAdmin.length) {
      for (const admin of admins) {
        await this.notify.dailySummary(
          admin.email,
          'Requests waiting for the final approval',
          forAdmin,
        );
        sent++;
      }
    }

    const forLecturers = await this.prisma.booking.findMany({
      where: { status: BookingStatus.PENDING_LECTURER },
      include: bookingInclude,
      orderBy: { startAt: 'asc' },
    });
    // group by lecturer
    const byLecturer = new Map<string, typeof forLecturers>();
    for (const b of forLecturers) {
      if (!b.supervisor) continue;
      const list = byLecturer.get(b.supervisor.email) ?? [];
      list.push(b);
      byLecturer.set(b.supervisor.email, list);
    }
    for (const [email, list] of byLecturer) {
      await this.notify.dailySummary(
        email,
        'Student requests waiting for your approval',
        list,
      );
      sent++;
    }
    return sent;
  }
}
