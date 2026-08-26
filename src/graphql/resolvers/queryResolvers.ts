import type { Priority, TicketStatus, User } from "@prisma/client";
import type { GraphQLContext } from "../context.js";
import { guarded } from "../errorMapping.js";
import { DateTime } from "luxon";
import { calculateSLAInfo, type SLAClockState } from "../../services/sla/slaEngine.js";
import { config } from "../../config.js";
import type { TicketFilters } from "../../repositories/ticketRepository.js";

interface TicketsArgs {
  status?: TicketStatus | null;
  priority?: Priority | null;
  assigneeId?: string | null;
  slaState?: SLAClockState | null;
  take?: number | null;
  cursor?: string | null;
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export const queryResolvers = {
  tickets: (
    _parent: unknown,
    args: TicketsArgs,
    context: GraphQLContext,
  ): Promise<{ nodes: unknown[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }> =>
    guarded(async () => {
      const filters: TicketFilters = {
        ...(args.status ? { status: args.status } : {}),
        ...(args.priority ? { priority: args.priority } : {}),
        ...(args.assigneeId ? { assigneeId: args.assigneeId } : {}),
      };

      // SLA state is computed, not stored - filtering by it means evaluating every
      // matching ticket in memory rather than pushing the filter down to SQL. Fine at
      // this dataset size; a larger system would either persist a denormalized state
      // column updated by a scheduled job, or paginate post-filter with a cursor that
      // accounts for skipped rows.
      if (args.slaState) {
        const holidaySet = await context.getHolidaySet();
        const now = DateTime.now().setZone(config.businessTimezone);
        const all = await context.services.ticket.listAllForFilter(filters);

        const matching = all.filter((ticket) => {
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
          return info.firstResponseState === args.slaState || info.resolutionState === args.slaState;
        });

        const take = Math.min(args.take ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
        const startIndex = args.cursor
          ? matching.findIndex((ticket) => ticket.id === args.cursor) + 1
          : 0;
        const page = matching.slice(startIndex, startIndex + take);
        const hasNextPage = startIndex + take < matching.length;
        const lastNode = page[page.length - 1];

        return {
          nodes: page,
          pageInfo: { hasNextPage, endCursor: lastNode ? lastNode.id : null },
        };
      }

      const take = Math.min(args.take ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
      const result = await context.services.ticket.listTickets(
        filters,
        take,
        args.cursor ?? undefined,
      );
      return {
        nodes: result.nodes,
        pageInfo: { hasNextPage: result.hasNextPage, endCursor: result.endCursor },
      };
    }),

  ticket: (_parent: unknown, args: { id: string }, context: GraphQLContext) =>
    guarded(async () => context.repositories.tickets.findById(args.id)),

  dashboard: (_parent: unknown, _args: unknown, context: GraphQLContext) =>
    guarded(async () => context.services.dashboard.getDashboard()),

  users: (_parent: unknown, args: { role?: "REPORTER" | "AGENT" | null }, context: GraphQLContext): Promise<User[]> =>
    guarded(async () => context.repositories.users.findMany(args.role ?? undefined)),

  holidays: (_parent: unknown, _args: unknown, context: GraphQLContext) =>
    guarded(async () => context.repositories.holidays.findAll()),

  me: (_parent: unknown, _args: unknown, context: GraphQLContext) =>
    guarded(async () =>
      context.currentUser ? context.repositories.users.findById(context.currentUser.id) : null,
    ),
};
