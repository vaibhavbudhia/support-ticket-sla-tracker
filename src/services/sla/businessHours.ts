import { DateTime } from "luxon";

/**
 * Business-hours calculator.
 *
 * All arithmetic happens in the configured `BUSINESS_TIMEZONE`. Business hours are
 * Monday-Friday, 09:00-18:00 (9 hours/day). Weekends and configured holidays
 * contribute zero business minutes.
 *
 * This module is intentionally pure and framework-agnostic: it knows nothing about
 * GraphQL, Prisma, or tickets. It just answers two questions:
 *   1. If I add N business minutes to a timestamp, when do I land? (addBusinessMinutes)
 *   2. How many business minutes elapsed between two timestamps? (businessMinutesBetween)
 */

export const BUSINESS_START_HOUR = 9;
export const BUSINESS_END_HOUR = 18;
export const BUSINESS_MINUTES_PER_DAY = (BUSINESS_END_HOUR - BUSINESS_START_HOUR) * 60;

export type HolidaySet = ReadonlySet<string>; // "yyyy-MM-dd" keys, in the business timezone

export function holidayKey(dt: DateTime): string {
  const key = dt.toFormat("yyyy-MM-dd");
  return key;
}

export function toBusinessZone(dt: DateTime, zone: string): DateTime {
  return dt.setZone(zone);
}

function isWeekend(dt: DateTime): boolean {
  // Luxon weekday: 1 = Monday ... 7 = Sunday
  return dt.weekday === 6 || dt.weekday === 7;
}

function isHoliday(dt: DateTime, holidays: HolidaySet): boolean {
  return holidays.has(holidayKey(dt));
}

export function isBusinessDay(dt: DateTime, holidays: HolidaySet): boolean {
  return !isWeekend(dt) && !isHoliday(dt, holidays);
}

function startOfBusinessWindow(dt: DateTime): DateTime {
  return dt.set({ hour: BUSINESS_START_HOUR, minute: 0, second: 0, millisecond: 0 });
}

function endOfBusinessWindow(dt: DateTime): DateTime {
  return dt.set({ hour: BUSINESS_END_HOUR, minute: 0, second: 0, millisecond: 0 });
}

/**
 * Given any instant, returns the next instant at which the business clock is
 * actively running. If `dt` already falls within business hours on a business
 * day, `dt` is returned unchanged. This never "consumes" business time - it is
 * a pure normalization step used before counting minutes.
 */
export function nextBusinessMoment(input: DateTime, holidays: HolidaySet): DateTime {
  let cursor = input;

  // Bounded loop: even with a long run of consecutive holidays this converges quickly,
  // but we still guard against pathological/misconfigured holiday data.
  for (let guard = 0; guard < 3650; guard += 1) {
    if (!isBusinessDay(cursor, holidays)) {
      cursor = startOfBusinessWindow(cursor.plus({ days: 1 }));
      continue;
    }

    const windowStart = startOfBusinessWindow(cursor);
    const windowEnd = endOfBusinessWindow(cursor);

    if (cursor < windowStart) {
      return windowStart;
    }
    if (cursor >= windowEnd) {
      cursor = startOfBusinessWindow(cursor.plus({ days: 1 }));
      continue;
    }
    return cursor;
  }

  throw new Error("nextBusinessMoment: exceeded search bound - check holiday configuration");
}

/**
 * Adds `minutes` of business time to `start`, skipping nights, weekends, and holidays.
 * `minutes` must be >= 0.
 */
export function addBusinessMinutes(
  start: DateTime,
  minutes: number,
  holidays: HolidaySet,
): DateTime {
  if (minutes < 0) {
    throw new Error("addBusinessMinutes: minutes must be >= 0");
  }

  let cursor = nextBusinessMoment(start, holidays);
  let remaining = minutes;

  for (let guard = 0; guard < 3650; guard += 1) {
    if (remaining === 0) {
      return cursor;
    }

    const windowEnd = endOfBusinessWindow(cursor);
    const minutesLeftToday = windowEnd.diff(cursor, "minutes").minutes;

    if (remaining <= minutesLeftToday) {
      return cursor.plus({ minutes: remaining });
    }

    remaining -= minutesLeftToday;
    cursor = nextBusinessMoment(startOfBusinessWindow(cursor).plus({ days: 1 }), holidays);
  }

  throw new Error("addBusinessMinutes: exceeded search bound - check holiday configuration");
}

/**
 * Counts business minutes elapsed between `start` and `end` (order-sensitive; if
 * `end` is before or equal to `start`, returns 0).
 */
export function businessMinutesBetween(
  start: DateTime,
  end: DateTime,
  holidays: HolidaySet,
): number {
  if (end <= start) {
    return 0;
  }

  let cursor = nextBusinessMoment(start, holidays);
  if (cursor >= end) {
    return 0;
  }

  let total = 0;

  for (let guard = 0; guard < 3650; guard += 1) {
    const windowEnd = endOfBusinessWindow(cursor);
    const segmentEnd = windowEnd < end ? windowEnd : end;
    total += segmentEnd.diff(cursor, "minutes").minutes;

    if (windowEnd >= end) {
      return Math.round(total);
    }

    cursor = nextBusinessMoment(startOfBusinessWindow(cursor).plus({ days: 1 }), holidays);
  }

  throw new Error("businessMinutesBetween: exceeded search bound - check holiday configuration");
}
