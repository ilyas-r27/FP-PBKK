import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

export interface SentMail {
  to: string[];
  subject: string;
  html: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly testMode: boolean;

  /** In tests nothing is sent: the messages are collected here instead. */
  readonly sent: SentMail[] = [];

  constructor(config: ConfigService) {
    this.from = config.get(
      'MAIL_FROM',
      'PinjamRuang <no-reply@pinjamruang.local>',
    );
    this.testMode = process.env.NODE_ENV === 'test';
    this.transporter = this.testMode
      ? createTransport({ jsonTransport: true })
      : createTransport({
          host: config.get('SMTP_HOST', 'localhost'),
          port: Number(config.get('SMTP_PORT', 1025)),
          secure: config.get('SMTP_SECURE') === 'true',
          auth: config.get('SMTP_USER')
            ? { user: config.get('SMTP_USER'), pass: config.get('SMTP_PASS') }
            : undefined,
          // Do not keep a request waiting for a mail server that is down.
          connectionTimeout: 5000,
          greetingTimeout: 5000,
        });
  }

  /**
   * Sends one e-mail. A failure is logged but never thrown: a booking must
   * not fail just because the mail server is unreachable.
   */
  async send(to: string | string[], subject: string, html: string) {
    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
    if (recipients.length === 0) return;
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: recipients,
        subject,
        html,
      });
      if (this.testMode) this.sent.push({ to: recipients, subject, html });
    } catch (error) {
      this.logger.error(
        `Could not send "${subject}": ${(error as Error).message}`,
      );
    }
  }
}
