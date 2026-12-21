export interface Usage {
  start: Date;
  end: Date;
  quantity: number;
}

/**
 * The largest total quantity in use at the same moment (sweep line).
 *
 * Adding up all bookings that touch a time window is wrong: two bookings of
 * 3 projectors at 08:00-09:00 and 10:00-11:00 never use 6 at once.
 * Instead every booking becomes two events, +quantity at its start and
 * -quantity at its end. Walking through the events in time order and
 * keeping a running sum gives the usage at every moment; its maximum is
 * the answer.
 *
 * Intervals are half-open [start, end): when one booking ends at 10:00 and
 * the next starts at 10:00 they do not overlap, so at the same time an end
 * (-) is processed before a start (+).
 *
 * Complexity: O(n log n) for the sort.
 */
export function maxConcurrent(usages: Usage[]): number {
  const events: { time: number; delta: number }[] = [];
  for (const u of usages) {
    if (u.end <= u.start || u.quantity <= 0) continue;
    events.push({ time: u.start.getTime(), delta: u.quantity });
    events.push({ time: u.end.getTime(), delta: -u.quantity });
  }
  events.sort((a, b) => a.time - b.time || a.delta - b.delta);

  let current = 0;
  let max = 0;
  for (const event of events) {
    current += event.delta;
    max = Math.max(max, current);
  }
  return max;
}

/** Cuts the usages to a window, so only the usage inside it counts. */
export function clipToWindow(usages: Usage[], start: Date, end: Date): Usage[] {
  return usages
    .map((u) => ({
      start: u.start > start ? u.start : start,
      end: u.end < end ? u.end : end,
      quantity: u.quantity,
    }))
    .filter((u) => u.start < u.end);
}
