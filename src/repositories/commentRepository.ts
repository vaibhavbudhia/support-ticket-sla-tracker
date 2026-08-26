import type { Comment, PrismaClient } from "@prisma/client";

export class CommentRepository {
  constructor(private readonly db: PrismaClient) {}

  findByTicketId(ticketId: string): Promise<Comment[]> {
    return this.db.comment.findMany({
      where: { ticketId },
      orderBy: { createdAt: "asc" },
    });
  }

  /** The earliest comment on a ticket authored by someone other than the reporter. */
  findFirstNonReporterComment(ticketId: string, reporterId: string): Promise<Comment | null> {
    return this.db.comment.findFirst({
      where: { ticketId, authorId: { not: reporterId } },
      orderBy: { createdAt: "asc" },
    });
  }

  create(data: { ticketId: string; authorId: string; content: string }): Promise<Comment> {
    return this.db.comment.create({ data });
  }
}
