import type { Ticket, User } from "@prisma/client";
import { DateTime } from "luxon";
import type { GraphQLContext } from "../context.js";
import { calculateSLAInfo, type SLAInfoResult } from "../../services/sla/slaEngine.js";
import { config } from "../../config.js";

function toIso(date: Date): string {
  return date.toISOString();
}

export const ticketFieldResolvers = {
  createdAt: (ticket: Ticket): string => toIso(ticket.createdAt),
  firstResponseAt: (ticket: Ticket): string | null =>
    ticket.firstResponseAt ? toIso(ticket.firstResponseAt) : null,
  resolvedAt: (ticket: Ticket): string | null =>
    ticket.resolvedAt ? toIso(ticket.resolvedAt) : null,

  reporter: (ticket: Ticket, _args: unknown, context: GraphQLContext): Promise<User | null> =>
    context.repositories.users.findById(ticket.reporterId),

  assignee: (ticket: Ticket, _args: unknown, context: GraphQLContext): Promise<User | null> =>
    ticket.assigneeId ? context.repositories.users.findById(ticket.assigneeId) : Promise.resolve(null),

  comments: (ticket: Ticket, _args: unknown, context: GraphQLContext) =>
    context.repositories.comments.findByTicketId(ticket.id),

  sla: async (
    ticket: Ticket,
    _args: unknown,
    context: GraphQLContext,
  ): Promise<{
    firstResponseDueAt: string;
    resolutionDueAt: string;
    firstResponseState: SLAInfoResult["firstResponseState"];
    resolutionState: SLAInfoResult["resolutionState"];
    firstResponseRemainingMinutes: number;
    resolutionRemainingMinutes: number;
  }> => {
    const holidaySet = await context.getHolidaySet();
    const now = DateTime.now().setZone(config.businessTimezone);

    const info = calculateSLAInfo(
      {
        priority: ticket.priority,
        createdAt: DateTime.fromJSDate(ticket.createdAt).setZone(config.businessTimezone),
        firstResponseAt: ticket.firstResponseAt
          ? DateTime.fromJSDate(ticket.firstResponseAt).setZone(config.businessTimezone)
          : null,
        resolvedAt: ticket.resolvedAt
          ? DateTime.fromJSDate(ticket.resolvedAt).setZone(config.businessTimezone)
          : null,
      },
      holidaySet,
      now,
    );

    return {
      firstResponseDueAt: info.firstResponseDueAt.toUTC().toISO() ?? "",
      resolutionDueAt: info.resolutionDueAt.toUTC().toISO() ?? "",
      firstResponseState: info.firstResponseState,
      resolutionState: info.resolutionState,
      firstResponseRemainingMinutes: Math.round(info.firstResponseRemainingMinutes),
      resolutionRemainingMinutes: Math.round(info.resolutionRemainingMinutes),
    };
  },
};
