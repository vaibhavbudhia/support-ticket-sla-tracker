import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { addBusinessMinutes, businessMinutesBetween } from "../../src/services/sla/businessHours.js";

const ZONE = "Asia/Kolkata";
const HOLIDAYS = new Set<string>(["2026-08-17"]); // a Monday

function dt(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: ZONE });
}

describe("addBusinessMinutes", () => {
  it("normal weekday calculation: adding minutes within the same business day", () => {
    // Wednesday 2026-08-12 is a plain business day.
    const start = dt("2026-08-12T10:00");
    const result = addBusinessMinutes(start, 120, new Set());
    expect(result.toISO()).toBe(dt("2026-08-12T12:00").toISO());
  });

  it("ticket created before business hours starts counting at 09:00", () => {
    const start = dt("2026-08-10T07:00"); // Monday 07:00
    const result = addBusinessMinutes(start, 60, new Set());
    expect(result.toISO()).toBe(dt("2026-08-10T10:00").toISO());
  });

  it("ticket created after business hours starts counting the next business day at 09:00", () => {
    const start = dt("2026-08-10T20:00"); // Monday 20:00
    const result = addBusinessMinutes(start, 30, new Set());
    expect(result.toISO()).toBe(dt("2026-08-11T09:30").toISO());
  });

  it("friday evening: only one minute counts before the weekend", () => {
    const start = dt("2026-08-14T17:59"); // Friday 17:59
    const result = addBusinessMinutes(start, 1, new Set());
    expect(result.toISO()).toBe(dt("2026-08-14T18:00").toISO());
  });

  it("weekend: a ticket created on Saturday counts from the next business period (Monday 09:00)", () => {
    const start = dt("2026-08-15T12:00"); // Saturday
    const result = addBusinessMinutes(start, 30, new Set());
    expect(result.toISO()).toBe(dt("2026-08-17T09:30").toISO());
  });

  it("weekend: a ticket created on Sunday counts from the next business period (Monday 09:00)", () => {
    const start = dt("2026-08-16T23:00"); // Sunday
    const result = addBusinessMinutes(start, 15, new Set());
    expect(result.toISO()).toBe(dt("2026-08-17T09:15").toISO());
  });

  it("public holiday: if Monday is a holiday, the next business period is Tuesday", () => {
    const start = dt("2026-08-14T17:00"); // Friday 17:00
    // Friday 17:00->18:00 = 1h, Monday(holiday)=0, Tuesday 09:00 onward.
    const result = addBusinessMinutes(start, 60 + 60, HOLIDAYS); // 1h Friday + 1h Tuesday
    expect(result.toISO()).toBe(dt("2026-08-18T10:00").toISO());
  });

  it("weekend + holiday combination", () => {
    // Friday 17:30, Monday is a holiday -> Fri contributes 30min, Sat/Sun/Mon = 0, Tue from 09:00
    const start = dt("2026-08-14T17:30");
    const result = addBusinessMinutes(start, 30 + 9 * 60, HOLIDAYS); // 30 min Fri + a full Tuesday (9h)
    expect(result.toISO()).toBe(dt("2026-08-18T18:00").toISO());
  });

  it("matches the spec's worked example: HIGH first-response (4h) from Friday 17:00", () => {
    // Friday 17:00 -> 18:00 (1h), Sat 0, Sun 0, Monday 09:00 -> 12:00 (3h) = 4h total
    const start = dt("2026-08-14T17:00");
    const result = addBusinessMinutes(start, 4 * 60, new Set());
    expect(result.toISO()).toBe(dt("2026-08-17T12:00").toISO());
  });

  it("SLA crossing multiple business days", () => {
    // Monday 09:00 + 20 business hours = 9h Mon + 9h Tue + 2h Wed = Wed 11:00
    const start = dt("2026-08-10T09:00");
    const result = addBusinessMinutes(start, 20 * 60, new Set());
    expect(result.toISO()).toBe(dt("2026-08-12T11:00").toISO());
  });

  it("rejects negative minutes", () => {
    expect(() => addBusinessMinutes(dt("2026-08-10T09:00"), -1, new Set())).toThrow();
  });
});

describe("businessMinutesBetween", () => {
  it("returns 0 when end is before or equal to start", () => {
    const a = dt("2026-08-10T10:00");
    expect(businessMinutesBetween(a, a, new Set())).toBe(0);
    expect(businessMinutesBetween(a, a.minus({ hours: 1 }), new Set())).toBe(0);
  });

  it("is the inverse of addBusinessMinutes for a same-day span", () => {
    const start = dt("2026-08-12T09:00");
    const end = dt("2026-08-12T15:30");
    expect(businessMinutesBetween(start, end, new Set())).toBe(6.5 * 60);
  });

  it("counts zero minutes across a pure weekend", () => {
    const start = dt("2026-08-14T18:00"); // Friday close
    const end = dt("2026-08-17T09:00"); // Monday open
    expect(businessMinutesBetween(start, end, new Set())).toBe(0);
  });

  it("excludes a holiday from the count", () => {
    const start = dt("2026-08-14T17:00"); // Friday
    const end = dt("2026-08-18T10:00"); // Tuesday 10:00, Monday is a holiday
    // Fri 1h + Tue 1h = 2h
    expect(businessMinutesBetween(start, end, HOLIDAYS)).toBe(120);
  });
});
