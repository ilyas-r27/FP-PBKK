import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../common/enums';
import { escapeHtml } from '../common/html';
import { formatRange } from '../common/time';
import { RulesService } from '../config/rules.service';
import { MailService } from '../mail/mail.service';
import { details, layout, paragraph } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';

/** The booking fields the e-mails need. */
export interface MailBooking {
  id: string;
  code: string;
  startAt: Date;
  endAt: Date;
  purpose: string;
  attendees: number;
  status: string;
  rejectionReason?: string | null;
  room: { code: string; name: string };
  requester: { name: string; email: string };
  supervisor?: { name: string; email: string } | null;
}

/** Who gets which e-mail at each step of the booking life cycle. */
@Injectable()
export class BookingNotificationsService {
  private readonly frontendUrl: string;

  constructor(
    private mail: MailService,
    private prisma: PrismaService,
    private rules: RulesService,
    config: ConfigService,
  ) {
    this.frontendUrl = config.get('FRONTEND_URL', 'http://localhost:3001');
  }

  /** New request(s) -> whoever decides the first step. */
  async submitted(bookings: MailBooking[]) {
    const first = bookings[0];
    if (!first) return;
    const to = first.supervisor
      ? [first.supervisor.email]
      : await this.adminEmails();
    const dates = bookings.map((b) => this.when(b)).join('\n');
    await this.mail.send(
      to,
      `[PinjamRuang] New booking request ${first.code}${bookings.length > 1 ? ` (+${bookings.length - 1} weeks)` : ''}`,
      layout(
        'A booking request is waiting for your decision',
        details([
          ['Requested by', first.requester.name],
          ['Room', `${first.room.code} – ${first.room.name}`],
          ['When', dates],
          ['Purpose', first.purpose],
          ['Attendees', first.attendees],
        ]),
        this.link(first, 'Review the request'),
      ),
    );
  }

  /** Step 1 approved by the lecturer -> admins decide, requester is informed. */
  async forwardedToAdmin(booking: MailBooking) {
    await this.mail.send(
      await this.adminEmails(),
      `[PinjamRuang] ${booking.code} approved by the lecturer, waiting for you`,
      layout(
        'A booking request needs the final approval',
        this.summary(booking),
        this.link(booking, 'Review the request'),
      ),
    );
    await this.mail.send(
      booking.requester.email,
      `[PinjamRuang] ${booking.code} approved by your lecturer`,
      layout(
        'Your lecturer approved your request',
        paragraph(
          'It is now waiting for the final approval of the department admin.',
        ) + this.summary(booking),
        this.link(booking, 'View booking'),
      ),
    );
  }

  async approved(booking: MailBooking) {
    await this.mail.send(
      booking.requester.email,
      `[PinjamRuang] ${booking.code} approved`,
      layout(
        'Your booking is approved ✔',
        this.summary(booking),
        this.link(booking, 'View booking'),
      ),
    );
  }

  async rejected(booking: MailBooking) {
    await this.mail.send(
      booking.requester.email,
      `[PinjamRuang] ${booking.code} rejected`,
      layout(
        'Your booking request was rejected',
        details([['Reason', booking.rejectionReason ?? '-']]) +
          this.summary(booking),
        this.link(booking, 'View booking'),
      ),
    );
  }

  async cancelled(booking: MailBooking, wasApproved: boolean) {
    await this.mail.send(
      booking.requester.email,
      `[PinjamRuang] ${booking.code} cancelled`,
      layout(
        'The booking was cancelled',
        this.summary(booking),
        this.link(booking, 'View booking'),
      ),
    );
    if (wasApproved) {
      await this.mail.send(
        await this.adminEmails(),
        `[PinjamRuang] ${booking.code} cancelled, the room is free again`,
        layout('An approved booking was cancelled', this.summary(booking)),
      );
    }
  }

  /** An edited request goes back to the first step. */
  async updated(booking: MailBooking) {
    const to = booking.supervisor
      ? [booking.supervisor.email]
      : await this.adminEmails();
    await this.mail.send(
      to,
      `[PinjamRuang] ${booking.code} was changed and needs a new decision`,
      layout(
        'A booking request was edited',
        this.summary(booking),
        this.link(booking, 'Review the request'),
      ),
    );
  }

  async reminder(booking: MailBooking) {
    await this.mail.send(
      booking.requester.email,
      `[PinjamRuang] Reminder: ${booking.room.code} ${this.when(booking)}`,
      layout(
        'Your booking starts soon',
        this.summary(booking),
        this.link(booking, 'View booking'),
      ),
    );
  }

  async dailySummary(to: string, title: string, bookings: MailBooking[]) {
    const rows = bookings
      .map(
        (b) =>
          `<li>${escapeHtml(b.code)} – ${escapeHtml(b.room.code)}, ${escapeHtml(this.when(b))} (${escapeHtml(b.requester.name)})</li>`,
      )
      .join('');
    await this.mail.send(
      to,
      `[PinjamRuang] ${bookings.length} request(s) waiting for you`,
      layout(title, `<ul>${rows}</ul>`, {
        url: `${this.frontendUrl}/approvals`,
        label: 'Open approvals',
      }),
    );
  }

  // --- helpers -------------------------------------------------------------

  async adminEmails() {
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN },
      select: { email: true },
    });
    return admins.map((a) => a.email);
  }

  private when(b: MailBooking) {
    return formatRange(b.startAt, b.endAt, this.rules.offsetMinutes);
  }

  private summary(b: MailBooking) {
    return details([
      ['Code', b.code],
      ['Room', `${b.room.code} – ${b.room.name}`],
      ['When', this.when(b)],
      ['Purpose', b.purpose],
      ['Requested by', b.requester.name],
      ['Status', b.status],
    ]);
  }

  private link(b: MailBooking, label: string) {
    return { url: `${this.frontendUrl}/bookings/${b.id}`, label };
  }
}
