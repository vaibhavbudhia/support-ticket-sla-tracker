import type { Comment, Holiday, Ticket, User } from "@prisma/client";
import type { GraphQLContext } from "../context.js";

export const commentFieldResolvers = {
  createdAt: (comment: Comment): string => comment.createdAt.toISOString(),
  author: (comment: Comment, _args: unknown, context: GraphQLContext): Promise<User | null> =>
    context.repositories.users.findById(comment.authorId),
  ticket: (comment: Comment, _args: unknown, context: GraphQLContext): Promise<Ticket | null> =>
    context.repositories.tickets.findById(comment.ticketId),
};

export const userFieldResolvers = {
  createdAt: (user: User): string => user.createdAt.toISOString(),
};

export const holidayFieldResolvers = {
  date: (holiday: Holiday): string => holiday.date.toISOString().slice(0, 10),
};
