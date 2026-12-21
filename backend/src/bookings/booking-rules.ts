import { BadRequestException } from '@nestjs/common';
import { Role } from '../common/enums';
import { HOUR, localDateKey, localMinutesOfDay } from '../common/time';

export interface RuleSettings {
  offsetMinutes: number;
  openHour: number;
  closeHour: number;
  maxBookingHours: number;
  studentMinLeadHours: number;
}

/**
 * The time rules of one booking. Pure function (no database), so it is easy
 * to unit test. Throws 400 with a readable message for the first broken rule.
 */
export function assertValidTimes(
  start: Date,
  end: Date,
  role: Role,
  now: Date,
  rules: RuleSettings,
) {
  const fail = (message: string) => {
    throw new BadRequestException(message);
  };

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
    fail('Invalid date');
  if (end <= start) fail('The end time must be after the start time');
  if (start <= now) fail('A booking cannot start in the past');

  if (
    role === Role.STUDENT &&
    start.getTime() - now.getTime() < rules.studentMinLeadHours * HOUR
  ) {
    fail(
      `Students must book at least ${rules.studentMinLeadHours} hours in advance`,
    );
  }

  const { offsetMinutes, openHour, closeHour } = rules;
  if (localDateKey(start, offsetMinutes) !== localDateKey(end, offsetMinutes)) {
    fail('A booking must start and end on the same day');
  }
  const startMinute = localMinutesOfDay(start, offsetMinutes);
  // 21:00 is the end of the day; as minutes-of-day an end at 21:00 is 1260.
  const endMinute = localMinutesOfDay(end, offsetMinutes);
  if (startMinute < openHour * 60 || endMinute > closeHour * 60) {
    fail(
      `Rooms can only be booked between ${pad(openHour)}:00 and ${pad(closeHour)}:00`,
    );
  }
  if (end.getTime() - start.getTime() > rules.maxBookingHours * HOUR) {
    fail(`A booking can last at most ${rules.maxBookingHours} hours`);
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
