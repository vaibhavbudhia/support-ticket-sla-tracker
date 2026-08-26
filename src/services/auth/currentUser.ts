import type { UserRole } from "@prisma/client";
import { forbidden, unauthorized } from "../errors.js";

export interface CurrentUser {
  id: string;
  role: UserRole;
}

/** Throws UNAUTHORIZED if nobody is logged in; otherwise returns the user. */
export function requireAuth(user: CurrentUser | null): CurrentUser {
  if (!user) {
    throw unauthorized();
  }
  return user;
}

/** Throws UNAUTHORIZED / FORBIDDEN unless the caller is an authenticated AGENT. */
export function requireAgent(user: CurrentUser | null, action: string): CurrentUser {
  const authed = requireAuth(user);
  if (authed.role !== "AGENT") {
    throw forbidden(`Only agents can ${action}.`);
  }
  return authed;
}
