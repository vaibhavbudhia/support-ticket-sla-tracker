import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const passwordHash = await argon2.hash("password123", { type: argon2.argon2id });

  const reporter = await prisma.user.upsert({
    where: { email: "reporter@example.com" },
    update: {},
    create: {
      name: "Riya Reporter",
      email: "reporter@example.com",
      passwordHash,
      role: "REPORTER",
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: "agent@example.com" },
    update: {},
    create: {
      name: "Aman Agent",
      email: "agent@example.com",
      passwordHash,
      role: "AGENT",
    },
  });

  await prisma.user.upsert({
    where: { email: "agent2@example.com" },
    update: {},
    create: {
      name: "Priya Agent",
      email: "agent2@example.com",
      passwordHash,
      role: "AGENT",
    },
  });

  const existingHoliday = await prisma.holiday.findFirst({
    where: { name: "Independence Day" },
  });
  if (!existingHoliday) {
    await prisma.holiday.create({
      data: { date: new Date("2026-08-15"), name: "Independence Day" },
    });
  }
  const existingHoliday2 = await prisma.holiday.findFirst({ where: { name: "Republic Day" } });
  if (!existingHoliday2) {
    await prisma.holiday.create({
      data: { date: new Date("2027-01-26"), name: "Republic Day" },
    });
  }

  const ticketSeeds = [
    {
      title: "Payment gateway failing for all customers",
      description: "Checkout is throwing a 500 error on the payment step in production.",
      priority: "URGENT" as const,
    },
    {
      title: "Login fails intermittently with expired token",
      description: "Some users are logged out unexpectedly within minutes of signing in.",
      priority: "HIGH" as const,
    },
    {
      title: "Dashboard chart colors hard to read",
      description: "The bar chart on the analytics dashboard uses low-contrast colors.",
      priority: "MEDIUM" as const,
    },
    {
      title: "Typo in footer copyright year",
      description: "The footer still says 2024 instead of the current year.",
      priority: "LOW" as const,
    },
  ];

  for (const seed of ticketSeeds) {
    const existing = await prisma.ticket.findFirst({ where: { title: seed.title } });
    if (!existing) {
      await prisma.ticket.create({
        data: {
          title: seed.title,
          description: seed.description,
          priority: seed.priority,
          reporterId: reporter.id,
        },
      });
    }
  }

  // eslint-disable-next-line no-console
  console.log("Seed complete.");
  // eslint-disable-next-line no-console
  console.log(`Reporter login: reporter@example.com / password123`);
  // eslint-disable-next-line no-console
  console.log(`Agent login:    agent@example.com / password123 (id: ${agent.id})`);
}

main()
  .catch((error: unknown) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
