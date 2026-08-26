import { describe, expect, it, beforeEach } from "vitest";
import type { Comment, Priority, Ticket, TicketStatus, User, UserRole } from "@prisma/client";
import { TicketService } from "../../src/services/ticket/ticketService.js";
import type { TicketFilters, TicketPage } from "../../src/repositories/ticketRepository.js";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

class FakeUserRepository {
  constructor(private users: Map<string, User>) {}
  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }
  findByEmail(email: string): Promise<User | null> {
    return Promise.resolve([...this.users.values()].find((u) => u.email === email) ?? null);
  }
  findMany(role?: UserRole): Promise<User[]> {
    const all = [...this.users.values()];
    return Promise.resolve(role ? all.filter((u) => u.role === role) : all);
  }
  create(data: { name: string; email: string; passwordHash: string; role: UserRole }): Promise<User> {
    const user: User = { id: nextId("user"), createdAt: new Date(), ...data };
    this.users.set(user.id, user);
    return Promise.resolve(user);
  }
}

class FakeTicketRepository {
  constructor(private tickets: Map<string, Ticket>) {}
  findById(id: string): Promise<Ticket | null> {
    return Promise.resolve(this.tickets.get(id) ?? null);
  }
  findPage(_filters: TicketFilters, _take: number, _cursor?: string): Promise<TicketPage> {
    return Promise.resolve({ nodes: [...this.tickets.values()], hasNextPage: false, endCursor: null });
  }
  findAll(_filters: TicketFilters): Promise<Ticket[]> {
    return Promise.resolve([...this.tickets.values()]);
  }
  findAllActive(): Promise<Ticket[]> {
    return Promise.resolve(
      [...this.tickets.values()].filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS"),
    );
  }
  countByStatus(status: TicketStatus): Promise<number> {
    return Promise.resolve([...this.tickets.values()].filter((t) => t.status === status).length);
  }
  create(data: { title: string; description: string; priority: Priority; reporterId: string }): Promise<Ticket> {
    const ticket: Ticket = {
      id: nextId("ticket"),
      title: data.title,
      description: data.description,
      priority: data.priority,
      status: "OPEN",
      reporterId: data.reporterId,
      assigneeId: null,
      createdAt: new Date(),
      firstResponseAt: null,
      resolvedAt: null,
      updatedAt: new Date(),
    };
    this.tickets.set(ticket.id, ticket);
    return Promise.resolve(ticket);
  }
  update(id: string, data: Partial<Ticket> & Record<string, unknown>): Promise<Ticket> {
    const existing = this.tickets.get(id);
    if (!existing) throw new Error("not found");
    // Support the {assignee: {connect: {id}}} shape used by TicketService.assignTicket
    const assigneeConnect = (data as { assignee?: { connect?: { id?: string } } }).assignee?.connect?.id;
    const updated: Ticket = {
      ...existing,
      ...(data as Partial<Ticket>),
      ...(assigneeConnect ? { assigneeId: assigneeConnect } : {}),
    };
    delete (updated as Record<string, unknown>)["assignee"];
    this.tickets.set(id, updated);
    return Promise.resolve(updated);
  }
  setFirstResponseIfUnset(id: string, at: Date): Promise<boolean> {
    const existing = this.tickets.get(id);
    if (!existing || existing.firstResponseAt !== null) return Promise.resolve(false);
    this.tickets.set(id, { ...existing, firstResponseAt: at });
    return Promise.resolve(true);
  }
}

class FakeCommentRepository {
  private comments: Comment[] = [];
  findByTicketId(ticketId: string): Promise<Comment[]> {
    return Promise.resolve(this.comments.filter((c) => c.ticketId === ticketId));
  }
  findFirstNonReporterComment(): Promise<Comment | null> {
    return Promise.resolve(null);
  }
  create(data: { ticketId: string; authorId: string; content: string }): Promise<Comment> {
    const comment: Comment = { id: nextId("comment"), createdAt: new Date(), ...data };
    this.comments.push(comment);
    return Promise.resolve(comment);
  }
}

describe("TicketService", () => {
  let users: FakeUserRepository;
  let tickets: FakeTicketRepository;
  let comments: FakeCommentRepository;
  let service: TicketService;
  let reporter: User;
  let agent: User;

  beforeEach(async () => {
    users = new FakeUserRepository(new Map());
    tickets = new FakeTicketRepository(new Map());
    comments = new FakeCommentRepository();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service = new TicketService(tickets as any, users as any, comments as any);

    reporter = await users.create({
      name: "Reporter",
      email: "reporter@test.com",
      passwordHash: "x",
      role: "REPORTER",
    });
    agent = await users.create({
      name: "Agent",
      email: "agent@test.com",
      passwordHash: "x",
      role: "AGENT",
    });
  });

  it("rejects ticket creation with an empty title", async () => {
    await expect(
      service.createTicket(
        { id: reporter.id, role: "REPORTER" },
        { title: "   ", description: "desc", priority: "LOW" },
      ),
    ).rejects.toThrow(/must not be empty/);
  });

  it("rejects ticket creation for unauthenticated users", async () => {
    await expect(
      service.createTicket(null, { title: "T", description: "D", priority: "LOW" }),
    ).rejects.toThrow();
  });

  it("creates a ticket for an authenticated reporter", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "Broken button", description: "It does nothing", priority: "MEDIUM" },
    );
    expect(ticket.status).toBe("OPEN");
    expect(ticket.reporterId).toBe(reporter.id);
  });

  it("only allows agents to assign tickets", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    await expect(
      service.assignTicket({ id: reporter.id, role: "REPORTER" }, ticket.id, agent.id),
    ).rejects.toThrow(/agents/);
  });

  it("rejects assigning to a non-existent user", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    await expect(
      service.assignTicket({ id: agent.id, role: "AGENT" }, ticket.id, "does-not-exist"),
    ).rejects.toThrow();
  });

  it("rejects operations on a non-existent ticket", async () => {
    await expect(
      service.assignTicket({ id: agent.id, role: "AGENT" }, "missing-ticket", agent.id),
    ).rejects.toThrow(/not found/);
  });

  it("allows an agent to assign a ticket to another agent", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    const assigned = await service.assignTicket({ id: agent.id, role: "AGENT" }, ticket.id, agent.id);
    expect(assigned.assigneeId).toBe(agent.id);
  });

  it("enforces valid status transitions", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    await expect(
      service.changeTicketStatus({ id: agent.id, role: "AGENT" }, ticket.id, "CLOSED"),
    ).rejects.toThrow(/cannot transition/);
  });

  it("records firstResponseAt on the first non-reporter comment, and never again", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );

    await service.addComment({ id: reporter.id, role: "REPORTER" }, ticket.id, "Reporter comment 1");
    let fetched = await tickets.findById(ticket.id);
    expect(fetched?.firstResponseAt).toBeNull();

    await service.addComment({ id: agent.id, role: "AGENT" }, ticket.id, "First agent reply");
    fetched = await tickets.findById(ticket.id);
    const firstTimestamp = fetched?.firstResponseAt;
    expect(firstTimestamp).not.toBeNull();

    await service.addComment({ id: agent.id, role: "AGENT" }, ticket.id, "Second agent reply");
    fetched = await tickets.findById(ticket.id);
    expect(fetched?.firstResponseAt?.getTime()).toBe(firstTimestamp?.getTime());
  });

  it("rejects an empty comment", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    await expect(
      service.addComment({ id: reporter.id, role: "REPORTER" }, ticket.id, "   "),
    ).rejects.toThrow(/must not be empty/);
  });

  it("resolveTicket sets resolvedAt and requires IN_PROGRESS -> RESOLVED", async () => {
    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "T", description: "D", priority: "LOW" },
    );
    await expect(service.resolveTicket({ id: agent.id, role: "AGENT" }, ticket.id)).rejects.toThrow();

    await service.changeTicketStatus({ id: agent.id, role: "AGENT" }, ticket.id, "IN_PROGRESS");
    const resolved = await service.resolveTicket({ id: agent.id, role: "AGENT" }, ticket.id);
    expect(resolved.status).toBe("RESOLVED");
    expect(resolved.resolvedAt).not.toBeNull();
  });
});
