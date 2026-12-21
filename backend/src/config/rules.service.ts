import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Booking rules from .env, with safe defaults. */
@Injectable()
export class RulesService {
  readonly offsetMinutes: number;
  readonly openHour: number;
  readonly closeHour: number;
  readonly maxBookingHours: number;
  readonly studentMinLeadHours: number;
  readonly maxRepeatWeeks: number;
  readonly lecturerEmailDomain: string;
  readonly uploadDir: string;

  constructor(config: ConfigService) {
    const num = (key: string, fallback: number) =>
      Number(config.get<string>(key) ?? fallback);
    this.offsetMinutes = num('TIMEZONE_OFFSET_MINUTES', 420);
    this.openHour = num('OPEN_HOUR', 7);
    this.closeHour = num('CLOSE_HOUR', 21);
    this.maxBookingHours = num('MAX_BOOKING_HOURS', 4);
    this.studentMinLeadHours = num('STUDENT_MIN_LEAD_HOURS', 24);
    this.maxRepeatWeeks = num('MAX_REPEAT_WEEKS', 12);
    this.lecturerEmailDomain = config.get('LECTURER_EMAIL_DOMAIN', 'its.ac.id');
    this.uploadDir = config.get('UPLOAD_DIR', './uploads');
  }

  /** Opening minutes per day, used for room utilisation. */
  get openMinutesPerDay() {
    return (this.closeHour - this.openHour) * 60;
  }
}
