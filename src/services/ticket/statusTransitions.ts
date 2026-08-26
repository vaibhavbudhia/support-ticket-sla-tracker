import type { TicketStatus } from "@prisma/client";
import { invalidStatusTransition } from "../errors.js";

/**
 * Allowed status transitions.
 *
 *   OPEN -> IN_PROGRESS
 *   IN_PROGRESS -> RESOLVED
 *   IN_PROGRESS -> OPEN            (agent pauses/returns work to the queue)
 *   RESOLVED -> CLOSED
 *   RESOLVED -> IN_PROGRESS        (explicit reopen while still fresh)
 *   CLOSED -> OPEN                 (explicit reopen; CLOSED can NOT jump straight
 *                                    back to IN_PROGRESS or RESOLVED - it must be
 *                                    reopened to OPEN first)
 *
 * Anything not listed here is rejected with INVALID_STATUS_TRANSITION.
 */
const ALLOWED_TRANSITIONS: Readonly<Record<TicketStatus, ReadonlyArray<TicketStatus>>> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED", "OPEN"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: ["OPEN"],
};

export function assertValidTransition(from: TicketStatus, to: TicketStatus): void {
  if (from === to) {
    throw invalidStatusTransition(from, to);
  }
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed || !allowed.includes(to)) {
    throw invalidStatusTransition(from, to);
  }
}
