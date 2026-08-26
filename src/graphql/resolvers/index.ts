import { queryResolvers } from "./queryResolvers.js";
import { mutationResolvers } from "./mutationResolvers.js";
import { ticketFieldResolvers } from "./ticketFieldResolvers.js";
import { commentFieldResolvers, userFieldResolvers, holidayFieldResolvers } from "./miscFieldResolvers.js";

export const resolvers = {
  Query: queryResolvers,
  Mutation: mutationResolvers,
  Ticket: ticketFieldResolvers,
  Comment: commentFieldResolvers,
  User: userFieldResolvers,
  Holiday: holidayFieldResolvers,
};
