import type { Comment, Priority, Ticket, TicketStatus } from "@prisma/client";
import type { TicketRepository, TicketFilters, TicketPage } from "../../repositories/ticketRepository.js";
import type { UserRepository } from "../../repositories/userRepository.js";
import type { CommentRepository } from "../../repositories/commentRepository.js";
import { AppError, ticketNotFound, userNotFound } from "../errors.js";
import { assertNonEmptyString, assertMaxLength } from "../../validation/validators.js";
import { assertValidTransition } from "./statusTransitions.js";
import { requireAgent, requireAuth, type CurrentUser } from "../auth/currentUser.js";

export interface CreateTicketInput {
  title: string;
  description: string;
  priority: Priority;
}

export class TicketService {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly users: UserRepository,
    private readonly comments: CommentRepository,
  ) {}

  async createTicket(actor: CurrentUser | null, input: CreateTicketInput): Promise<Ticket> {
    const user = requireAuth(actor);
    const title = assertMaxLength(assertNonEmptyString(input.title, "Title"), "Title", 200);
    const description = assertNonEmptyString(input.description, "Description");

    return this.tickets.create({
      title,
      description,
      priority: input.priority,
      reporterId: user.id,
    });
  }

  async getTicketOrThrow(ticketId: string): Promise<Ticket> {
    const ticket = await this.tickets.findById(ticketId);
    if (!ticket) {
      throw ticketNotFound(ticketId);
    }
    return ticket;
  }

  async listTickets(filters: TicketFilters, take: number, cursor?: string): Promise<TicketPage> {
    return this.tickets.findPage(filters, take, cursor);
  }

  async listAllForFilter(filters: TicketFilters): Promise<Ticket[]> {
    return this.tickets.findAll(filters);
  }

  async assignTicket(
    actor: CurrentUser | null,
    ticketId: string,
    assigneeId: string,
  ): Promise<Ticket> {
    requireAgent(actor, "assign tickets");

    const ticket = await this.getTicketOrThrow(ticketId);
    const assignee = await this.users.findById(assigneeId);
    if (!assignee) {
      throw userNotFound(assigneeId);
    }
    if (assignee.role !== "AGENT") {
      throw new AppError("VALIDATION_ERROR", "Tickets can only be assigned to agents.");
    }

    return this.tickets.update(ticket.id, { assignee: { connect: { id: assignee.id } } });
  }

  async changeTicketStatus(
    actor: CurrentUser | null,
    ticketId: string,
    nextStatus: TicketStatus,
  ): Promise<Ticket> {
    requireAgent(actor, "change ticket status");

    const ticket = await this.getTicketOrThrow(ticketId);
    assertValidTransition(ticket.status, nextStatus);

    if (nextStatus === "RESOLVED" && ticket.resolvedAt === null) {
      return this.tickets.update(ticket.id, { status: nextStatus, resolvedAt: new Date() });
    }

    // Reopening a previously resolved ticket clears the resolution timestamp so the
    // resolution SLA clock resumes running instead of staying frozen.
    if (ticket.status === "RESOLVED" && nextStatus === "IN_PROGRESS") {
      return this.tickets.update(ticket.id, { status: nextStatus, resolvedAt: null });
    }

    return this.tickets.update(ticket.id, { status: nextStatus });
  }

  async resolveTicket(actor: CurrentUser | null, ticketId: string): Promise<Ticket> {
    requireAgent(actor, "resolve tickets");

    const ticket = await this.getTicketOrThrow(ticketId);
    assertValidTransition(ticket.status, "RESOLVED");

    return this.tickets.update(ticket.id, { status: "RESOLVED", resolvedAt: new Date() });
  }

  async addComment(
    actor: CurrentUser | null,
    ticketId: string,
    content: string,
  ): Promise<Comment> {
    const user = requireAuth(actor);
    const trimmed = assertNonEmptyString(content, "Comment");

    const ticket = await this.getTicketOrThrow(ticketId);

    const comment = await this.comments.create({
      ticketId: ticket.id,
      authorId: user.id,
      content: trimmed,
    });

    // First response = first comment authored by someone other than the reporter.
    // Only record it once; subsequent comments must never move the timestamp.
    // setFirstResponseIfUnset is a conditional update, so two near-simultaneous
    // "first" comments can't both win and overwrite each other.
    if (ticket.firstResponseAt === null && user.id !== ticket.reporterId) {
      await this.tickets.setFirstResponseIfUnset(ticket.id, comment.createdAt);
    }

    return comment;
  }

  async listComments(ticketId: string): Promise<Comment[]> {
    return this.comments.findByTicketId(ticketId);
  }
}
