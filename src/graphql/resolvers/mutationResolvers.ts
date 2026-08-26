import type { Priority, TicketStatus, UserRole } from "@prisma/client";
import type { GraphQLContext } from "../context.js";
import { guarded } from "../errorMapping.js";

export const mutationResolvers = {
  register: (
    _parent: unknown,
    args: { name: string; email: string; password: string; role: UserRole },
    context: GraphQLContext,
  ) => guarded(async () => context.services.auth.register(args)),

  login: (
    _parent: unknown,
    args: { email: string; password: string },
    context: GraphQLContext,
  ) => guarded(async () => context.services.auth.login(args)),

  createTicket: (
    _parent: unknown,
    args: { title: string; description: string; priority: Priority },
    context: GraphQLContext,
  ) => guarded(async () => context.services.ticket.createTicket(context.currentUser, args)),

  assignTicket: (
    _parent: unknown,
    args: { ticketId: string; assigneeId: string },
    context: GraphQLContext,
  ) =>
    guarded(async () =>
      context.services.ticket.assignTicket(context.currentUser, args.ticketId, args.assigneeId),
    ),

  changeTicketStatus: (
    _parent: unknown,
    args: { ticketId: string; status: TicketStatus },
    context: GraphQLContext,
  ) =>
    guarded(async () =>
      context.services.ticket.changeTicketStatus(context.currentUser, args.ticketId, args.status),
    ),

  addComment: (
    _parent: unknown,
    args: { ticketId: string; content: string },
    context: GraphQLContext,
  ) =>
    guarded(async () =>
      context.services.ticket.addComment(context.currentUser, args.ticketId, args.content),
    ),

  resolveTicket: (_parent: unknown, args: { ticketId: string }, context: GraphQLContext) =>
    guarded(async () => context.services.ticket.resolveTicket(context.currentUser, args.ticketId)),
};
