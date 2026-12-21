import { clipToWindow, maxConcurrent } from './max-concurrent';

const at = (hour: number) => new Date(Date.UTC(2026, 11, 22, hour));
const use = (start: number, end: number, quantity: number) => ({
  start: at(start),
  end: at(end),
  quantity,
});

describe('maxConcurrent (sweep line)', () => {
  it('is 0 without usages', () => {
    expect(maxConcurrent([])).toBe(0);
  });

  it('adds up bookings that overlap', () => {
    expect(maxConcurrent([use(8, 10, 2), use(9, 11, 3)])).toBe(5);
  });

  it('does not add up bookings that never overlap', () => {
    expect(maxConcurrent([use(8, 9, 3), use(10, 11, 3)])).toBe(3);
  });

  it('treats back-to-back bookings as not overlapping (half-open)', () => {
    expect(maxConcurrent([use(8, 10, 4), use(10, 12, 4)])).toBe(4);
  });

  it('finds the peak among many bookings', () => {
    // 8-12:1, 9-10:2, 9-11:1, 11-13:5 -> peak 5+... at 11-12: 1+5 = 6
    expect(
      maxConcurrent([
        use(8, 12, 1),
        use(9, 10, 2),
        use(9, 11, 1),
        use(11, 13, 5),
      ]),
    ).toBe(6);
  });

  it('ignores empty intervals and zero quantities', () => {
    expect(maxConcurrent([use(9, 9, 5), use(8, 10, 0)])).toBe(0);
  });
});

describe('clipToWindow', () => {
  it('cuts usages to the window and drops those outside it', () => {
    const clipped = clipToWindow(
      [use(6, 9, 1), use(12, 14, 1), use(15, 16, 1)],
      at(8),
      at(13),
    );
    expect(clipped).toEqual([use(8, 9, 1), use(12, 13, 1)]);
  });

  it('only counts the overlap that happens inside the window', () => {
    // 2 + 3 overlap only at 6-7, before the window 7-10
    const usages = [use(5, 8, 2), use(6, 7, 3)];
    expect(maxConcurrent(clipToWindow(usages, at(7), at(10)))).toBe(2);
  });
});
