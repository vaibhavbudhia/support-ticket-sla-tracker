import { DateTime } from "luxon";
import type { Priority } from "@prisma/client";
import { addBusinessMinutes, businessMinutesBetween, type HolidaySet } from "./businessHours.js";
import { AT_RISK_THRESHOLD, getSLAPolicy } from "./policies.js";

export type SLAClockState = "ON_TRACK" | "AT_RISK" | "BREACHED";

export interface SLAClockResult {
  dueAt: DateTime;
  state: SLAClockState;
  remainingMinutes: number;
}

export interface SLAInfoResult {
  firstResponseDueAt: DateTime;
  resolutionDueAt: DateTime;
  firstResponseState: SLAClockState;
  resolutionState: SLAClockState;
  firstResponseRemainingMinutes: number;
  resolutionRemainingMinutes: number;
}

export interface TicketSLAInput {
  priority: Priority;
  createdAt: DateTime;
  firstResponseAt: DateTime | null;
  resolvedAt: DateTime | null;
}

/**
 * Computes the state of a single SLA clock (first-response or resolution).
 *
 * Once `completedAt` is set (the event actually happened), the clock is frozen:
 * its state is fixed at whatever it was the moment the event occurred, and it can
 * never become BREACHED afterwards purely due to the passage of time.
 */
export function calculateClock(
  createdAt: DateTime,
  targetMinutes: number,
  completedAt: DateTime | null,
  now: DateTime,
  holidays: HolidaySet,
): SLAClockResult {
  const dueAt = addBusinessMinutes(createdAt, targetMinutes, holidays);

  if (completedAt !== null) {
    const consumedMinutes = businessMinutesBetween(createdAt, completedAt, holidays);
    const fractionConsumed = targetMinutes === 0 ? Infinity : consumedMinutes / targetMinutes;
    const state: SLAClockState =
      completedAt > dueAt
        ? "BREACHED"
        : fractionConsumed > AT_RISK_THRESHOLD
          ? "AT_RISK"
          : "ON_TRACK";

    return { dueAt, state, remainingMinutes: 0 };
  }

  if (now >= dueAt) {
    return { dueAt, state: "BREACHED", remainingMinutes: 0 };
  }

  const consumedMinutes = businessMinutesBetween(createdAt, now, holidays);
  const fractionConsumed = targetMinutes === 0 ? Infinity : consumedMinutes / targetMinutes;
  const remainingMinutes = businessMinutesBetween(now, dueAt, holidays);
  const state: SLAClockState = fractionConsumed > AT_RISK_THRESHOLD ? "AT_RISK" : "ON_TRACK";

  return { dueAt, state, remainingMinutes };
}

/**
 * Computes both SLA clocks (first response + resolution) for a ticket.
 * This is the single entry point resolvers/services should call - no SLA math
 * should ever be duplicated at the call site.
 */
export function calculateSLAInfo(
  input: TicketSLAInput,
  holidays: HolidaySet,
  now: DateTime,
): SLAInfoResult {
  const policy = getSLAPolicy(input.priority);

  const firstResponse = calculateClock(
    input.createdAt,
    policy.firstResponseMinutes,
    input.firstResponseAt,
    now,
    holidays,
  );

  const resolution = calculateClock(
    input.createdAt,
    policy.resolutionMinutes,
    input.resolvedAt,
    now,
    holidays,
  );

  return {
    firstResponseDueAt: firstResponse.dueAt,
    resolutionDueAt: resolution.dueAt,
    firstResponseState: firstResponse.state,
    resolutionState: resolution.state,
    firstResponseRemainingMinutes: firstResponse.remainingMinutes,
    resolutionRemainingMinutes: resolution.remainingMinutes,
  };
}
