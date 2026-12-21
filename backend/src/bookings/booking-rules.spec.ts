import { BadRequestException } from '@nestjs/common';
import { Role } from '../common/enums';
import { assertValidTimes, RuleSettings } from './booking-rules';

const rules: RuleSettings = {
  offsetMinutes: 420, // UTC+7
  openHour: 7,
  closeHour: 21,
  maxBookingHours: 4,
  studentMinLeadHours: 24,
};
// local (UTC+7) time -> UTC Date
const local = (day: number, hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 11, day, hour - 7, minute));
const now = local(21, 12); // Mon 21 Dec 2026 12:00 local

const check =
  (start: Date, end: Date, role: Role = Role.STUDENT) =>
  () =>
    assertValidTimes(start, end, role, now, rules);

describe('assertValidTimes', () => {
  it('accepts a normal booking', () => {
    expect(check(local(23, 9), local(23, 11))).not.toThrow();
  });

  it('accepts a booking that ends exactly at closing time', () => {
    expect(check(local(23, 18), local(23, 21))).not.toThrow();
  });

  it('rejects an end before the start', () => {
    expect(check(local(23, 11), local(23, 9))).toThrow(
      'end time must be after',
    );
  });

  it('rejects a booking in the past', () => {
    expect(check(local(20, 9), local(20, 10), Role.LECTURER)).toThrow(
      'in the past',
    );
  });

  it('requires students to book 24 hours ahead', () => {
    expect(check(local(22, 9), local(22, 10))).toThrow('24 hours in advance');
  });

  it('lets lecturers book on short notice', () => {
    expect(check(local(21, 14), local(21, 15), Role.LECTURER)).not.toThrow();
  });

  it('rejects a booking before opening time', () => {
    expect(check(local(23, 6, 30), local(23, 8))).toThrow(
      'between 07:00 and 21:00',
    );
  });

  it('rejects a booking after closing time', () => {
    expect(check(local(23, 20), local(23, 21, 30))).toThrow(
      BadRequestException,
    );
  });

  it('rejects a booking over two days', () => {
    expect(check(local(23, 20), local(24, 8))).toThrow('same day');
  });

  it('rejects a booking longer than 4 hours', () => {
    expect(check(local(23, 8), local(23, 12, 30))).toThrow('at most 4 hours');
  });

  it('uses local time, not UTC (09:00 WIB is 02:00 UTC)', () => {
    expect(local(23, 9).getUTCHours()).toBe(2);
    expect(check(local(23, 9), local(23, 10))).not.toThrow();
  });
});
