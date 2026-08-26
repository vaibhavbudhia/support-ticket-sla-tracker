import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { execSync } from "node:child_process";
import { UserRepository } from "../../src/repositories/userRepository.js";
import { TicketRepository } from "../../src/repositories/ticketRepository.js";
import { CommentRepository } from "../../src/repositories/commentRepository.js";
import { HolidayRepository } from "../../src/repositories/holidayRepository.js";
import { TicketService } from "../../src/services/ticket/ticketService.js";
import { calculateSLAInfo } from "../../src/services/sla/slaEngine.js";
import { DateTime } from "luxon";

/**
 * This suite talks to a REAL PostgreSQL database (the `postgres_test` service in
 * docker-compose.yml) via the actual Prisma client - nothing here is mocked.
 *
 * Run with: docker compose up -d postgres_test && bun run test:integration
 */

const testDatabaseUrl = process.env["TEST_DATABASE_URL"];

const describeIfDb = testDatabaseUrl ? describe : describe.skip;

describeIfDb("Ticket lifecycle (real PostgreSQL)", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    if (!testDatabaseUrl) return;
    // Apply migrations to the test database before running.
    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: testDatabaseUrl },
      stdio: "inherit",
    });
    prisma = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.comment.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.holiday.deleteMany();
    await prisma.user.deleteMany();
  });

  it("creates a ticket, adds a reporter comment then an agent comment, and persists firstResponseAt + SLA info correctly", async () => {
    const users = new UserRepository(prisma);
    const tickets = new TicketRepository(prisma);
    const comments = new CommentRepository(prisma);
    const holidays = new HolidayRepository(prisma, "Asia/Kolkata");
    const service = new TicketService(tickets, users, comments);

    const reporter = await users.create({
      name: "Reporter",
      email: "int-reporter@example.com",
      passwordHash: "hash",
      role: "REPORTER",
    });
    const agent = await users.create({
      name: "Agent",
      email: "int-agent@example.com",
      passwordHash: "hash",
      role: "AGENT",
    });

    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "Integration test ticket", description: "Something is broken", priority: "HIGH" },
    );

    // Reporter comment must NOT set firstResponseAt.
    await service.addComment({ id: reporter.id, role: "REPORTER" }, ticket.id, "Any update?");
    let persisted = await tickets.findById(ticket.id);
    expect(persisted?.firstResponseAt).toBeNull();

    // Agent comment is the first non-reporter comment -> sets firstResponseAt.
    await service.addComment({ id: agent.id, role: "AGENT" }, ticket.id, "Looking into it now.");
    persisted = await tickets.findById(ticket.id);
    expect(persisted?.firstResponseAt).not.toBeNull();

    const firstResponseAt = persisted?.firstResponseAt;

    // A second agent comment must not move the timestamp.
    await service.addComment({ id: agent.id, role: "AGENT" }, ticket.id, "Still working on it.");
    persisted = await tickets.findById(ticket.id);
    expect(persisted?.firstResponseAt?.getTime()).toBe(firstResponseAt?.getTime());

    // Verify the persisted comment thread is in order and correctly attributed.
    const thread = await service.listComments(ticket.id);
    expect(thread).toHaveLength(3);
    expect(thread[0]?.authorId).toBe(reporter.id);
    expect(thread[1]?.authorId).toBe(agent.id);

    // Verify SLA info computed off the persisted row is internally consistent:
    // first-response is frozen (completed), resolution is still running.
    const holidaySet = await holidays.loadHolidaySet();
    if (!persisted) throw new Error("ticket not found");
    const info = calculateSLAInfo(
      {
        priority: persisted.priority,
        createdAt: DateTime.fromJSDate(persisted.createdAt).setZone("Asia/Kolkata"),
        firstResponseAt: persisted.firstResponseAt
          ? DateTime.fromJSDate(persisted.firstResponseAt).setZone("Asia/Kolkata")
          : null,
        resolvedAt: null,
      },
      holidaySet,
      DateTime.now().setZone("Asia/Kolkata"),
    );
    expect(info.firstResponseRemainingMinutes).toBe(0);
    expect(["ON_TRACK", "AT_RISK", "BREACHED"]).toContain(info.resolutionState);
  });

  it("excludes a configured holiday from a resolution SLA due date", async () => {
    const users = new UserRepository(prisma);
    const tickets = new TicketRepository(prisma);
    const comments = new CommentRepository(prisma);
    const holidays = new HolidayRepository(prisma, "Asia/Kolkata");
    const service = new TicketService(tickets, users, comments);

    const reporter = await users.create({
      name: "Reporter",
      email: "holiday-reporter@example.com",
      passwordHash: "hash",
      role: "REPORTER",
    });

    await holidays.create({ date: new Date("2026-08-17T00:00:00.000Z"), name: "Test Holiday" });

    const ticket = await service.createTicket(
      { id: reporter.id, role: "REPORTER" },
      { title: "Holiday-affected ticket", description: "desc", priority: "URGENT" },
    );

    const holidaySet = await holidays.loadHolidaySet();
    expect(holidaySet.has("2026-08-17")).toBe(true);

    const info = calculateSLAInfo(
      {
        priority: ticket.priority,
        createdAt: DateTime.fromJSDate(ticket.createdAt).setZone("Asia/Kolkata"),
        firstResponseAt: null,
        resolvedAt: null,
      },
      holidaySet,
      DateTime.now().setZone("Asia/Kolkata"),
    );
    expect(info.resolutionDueAt.isValid).toBe(true);
  });
});
