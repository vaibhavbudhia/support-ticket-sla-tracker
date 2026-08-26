import type { Priority } from "@prisma/client";

export interface SLAPolicy {
  firstResponseMinutes: number;
  resolutionMinutes: number;
}

// Default SLA policies, expressed in business minutes.
// Business day = 9 hours (09:00-18:00), so e.g. URGENT's 4h resolution target = 240 minutes.
export const DEFAULT_SLA_POLICIES: Readonly<Record<Priority, SLAPolicy>> = {
  URGENT: { firstResponseMinutes: 1 * 60, resolutionMinutes: 4 * 60 },
  HIGH: { firstResponseMinutes: 4 * 60, resolutionMinutes: 24 * 60 },
  MEDIUM: { firstResponseMinutes: 8 * 60, resolutionMinutes: 48 * 60 },
  LOW: { firstResponseMinutes: 24 * 60, resolutionMinutes: 72 * 60 },
};

export function getSLAPolicy(priority: Priority): SLAPolicy {
  const policy = DEFAULT_SLA_POLICIES[priority];
  if (!policy) {
    throw new Error(`No SLA policy configured for priority: ${String(priority)}`);
  }
  return policy;
}

// The fraction of SLA budget consumed at which a clock moves from ON_TRACK to AT_RISK.
// Boundary behavior: exactly 75.0% consumed is still ON_TRACK; AT_RISK begins strictly
// above 75%. This is documented in the README.
export const AT_RISK_THRESHOLD = 0.75;
