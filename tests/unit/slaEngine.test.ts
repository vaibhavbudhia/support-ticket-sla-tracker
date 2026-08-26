import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { calculateClock, calculateSLAInfo } from "../../src/services/sla/slaEngine.js";

const ZONE = "Asia/Kolkata";
function dt(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: ZONE });
}

describe("calculateClock", () => {
  it("is ON_TRACK when less than 75% of the budget is consumed", () => {
    const created = dt("2026-08-12T09:00"); // Wednesday
    const now = dt("2026-08-12T15:00"); // 6h elapsed of an 8h(480min) budget = 75% exactly
    const result = calculateClock(created, 480, null, now, new Set());
    expect(result.state).toBe("ON_TRACK"); // exactly 75% is documented as still ON_TRACK
  });

  it("becomes AT_RISK once strictly more than 75% of the budget is consumed", () => {
    const created = dt("2026-08-12T09:00");
    const now = dt("2026-08-12T15:01"); // 6h1m of 8h budget > 75%
    const result = calculateClock(created, 480, null, now, new Set());
    expect(result.state).toBe("AT_RISK");
  });

  it("becomes BREACHED once the due time has passed", () => {
    const created = dt("2026-08-12T09:00"); // Wednesday, 8h budget due at 17:00 same day
    const now = dt("2026-08-12T17:01");
    const result = calculateClock(created, 480, null, now, new Set());
    expect(result.state).toBe("BREACHED");
    expect(result.remainingMinutes).toBe(0);
  });

  it("first-response SLA: completing before the due time freezes it ON_TRACK forever", () => {
    // Ticket created Monday 09:00, first response due 4h later (13:00). Agent responds at 11:00.
    const created = dt("2026-08-10T09:00");
    const completedAt = dt("2026-08-10T11:00");
    const muchLater = dt("2026-08-20T09:00"); // many days later, ticket still "open"
    const result = calculateClock(created, 240, completedAt, muchLater, new Set());
    expect(result.state).toBe("ON_TRACK");
    expect(result.remainingMinutes).toBe(0);
  });

  it("a completed SLA never becomes BREACHED later, even if it was borderline at completion", () => {
    const created = dt("2026-08-10T09:00");
    // Responds at 13:30, 30 min after the 4h(240min) due time of 13:00 -> breached at completion.
    const completedAt = dt("2026-08-10T13:30");
    const result = calculateClock(created, 240, completedAt, dt("2026-09-01T09:00"), new Set());
    expect(result.state).toBe("BREACHED");
    // Confirm it stays BREACHED and doesn't change with a different "now".
    const resultLater = calculateClock(created, 240, completedAt, dt("2026-12-01T09:00"), new Set());
    expect(resultLater.state).toBe("BREACHED");
  });

  it("resolution SLA freezes independently from first-response SLA", () => {
    const created = dt("2026-08-10T09:00");
    const resolvedAt = dt("2026-08-10T10:00"); // resolved almost immediately
    const result = calculateClock(created, 24 * 60, resolvedAt, dt("2026-08-25T09:00"), new Set());
    expect(result.state).toBe("ON_TRACK");
  });
});

describe("calculateSLAInfo", () => {
  it("computes independent due dates for first response and resolution using the priority policy", () => {
    const created = dt("2026-08-10T09:00"); // Monday
    const now = dt("2026-08-10T09:30");
    const info = calculateSLAInfo(
      { priority: "URGENT", createdAt: created, firstResponseAt: null, resolvedAt: null },
      new Set(),
      now,
    );
    // URGENT: 1h first response, 4h resolution
    expect(info.firstResponseDueAt.toISO()).toBe(dt("2026-08-10T10:00").toISO());
    expect(info.resolutionDueAt.toISO()).toBe(dt("2026-08-10T13:00").toISO());
    expect(info.firstResponseState).toBe("ON_TRACK");
    expect(info.resolutionState).toBe("ON_TRACK");
  });

  it("reflects a mixed state: first response met, resolution still running", () => {
    const created = dt("2026-08-10T09:00");
    const firstResponseAt = dt("2026-08-10T09:15");
    const now = dt("2026-08-10T09:20");
    const info = calculateSLAInfo(
      { priority: "URGENT", createdAt: created, firstResponseAt, resolvedAt: null },
      new Set(),
      now,
    );
    expect(info.firstResponseState).toBe("ON_TRACK");
    expect(info.firstResponseRemainingMinutes).toBe(0);
    expect(info.resolutionState).toBe("ON_TRACK");
    expect(info.resolutionRemainingMinutes).toBeGreaterThan(0);
  });
});
