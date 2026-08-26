import type { Prisma, PrismaClient, Priority, Ticket, TicketStatus } from "@prisma/client";

export interface TicketFilters {
  status?: TicketStatus;
  priority?: Priority;
  assigneeId?: string;
}

export interface TicketPage {
  nodes: Ticket[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export class TicketRepository {
  constructor(private readonly db: PrismaClient) {}

  findById(id: string): Promise<Ticket | null> {
    return this.db.ticket.findUnique({ where: { id } });
  }

  async findPage(filters: TicketFilters, take: number, cursor?: string): Promise<TicketPage> {
    const where: Prisma.TicketWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
    };

    // Fetch one extra row to know whether a next page exists.
    const rows = await this.db.ticket.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasNextPage = rows.length > take;
    const nodes = hasNextPage ? rows.slice(0, take) : rows;
    const lastNode = nodes[nodes.length - 1];
    const endCursor = lastNode ? lastNode.id : null;

    return { nodes, hasNextPage, endCursor };
  }

  /** Fetches all tickets matching non-SLA filters, used when filtering by computed SLA state. */
  findAll(filters: TicketFilters): Promise<Ticket[]> {
    const where: Prisma.TicketWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
    };
    return this.db.ticket.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  }

  findAllActive(): Promise<Ticket[]> {
    return this.db.ticket.findMany({
      where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
    });
  }

  countByStatus(status: TicketStatus): Promise<number> {
    return this.db.ticket.count({ where: { status } });
  }

  create(data: {
    title: string;
    description: string;
    priority: Priority;
    reporterId: string;
  }): Promise<Ticket> {
    return this.db.ticket.create({ data });
  }

  update(id: string, data: Prisma.TicketUpdateInput): Promise<Ticket> {
    return this.db.ticket.update({ where: { id }, data });
  }

  /**
   * Sets firstResponseAt only if it is still null, guarding against a race between
   * two concurrent "first" comments. Returns true if this call is the one that set it.
   */
  async setFirstResponseIfUnset(id: string, at: Date): Promise<boolean> {
    const result = await this.db.ticket.updateMany({
      where: { id, firstResponseAt: null },
      data: { firstResponseAt: at },
    });
    return result.count === 1;
  }
}
