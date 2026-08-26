import type { YogaInitialContext } from "graphql-yoga";
import { prisma } from "../db/client.js";
import { UserRepository } from "../repositories/userRepository.js";
import { TicketRepository } from "../repositories/ticketRepository.js";
import { CommentRepository } from "../repositories/commentRepository.js";
import { HolidayRepository } from "../repositories/holidayRepository.js";
import { AuthService } from "../services/auth/authService.js";
import { TicketService } from "../services/ticket/ticketService.js";
import { DashboardService } from "../services/ticket/dashboardService.js";
import { verifyToken } from "../services/auth/jwt.js";
import { config } from "../config.js";
import type { CurrentUser } from "../services/auth/currentUser.js";

export interface GraphQLContext {
  currentUser: CurrentUser | null;
  services: {
    auth: AuthService;
    ticket: TicketService;
    dashboard: DashboardService;
  };
  repositories: {
    users: UserRepository;
    tickets: TicketRepository;
    comments: CommentRepository;
    holidays: HolidayRepository;
  };
  /** Memoized per-request holiday lookup, so a ticket list doesn't re-query holidays N times. */
  getHolidaySet: () => Promise<Set<string>>;
}

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  return match ? match[1] ?? null : null;
}

export async function createContext(initial: YogaInitialContext): Promise<GraphQLContext> {
  const users = new UserRepository(prisma);
  const tickets = new TicketRepository(prisma);
  const comments = new CommentRepository(prisma);
  const holidays = new HolidayRepository(prisma, config.businessTimezone);

  const authHeader = initial.request.headers.get("authorization");
  const token = extractBearerToken(authHeader);
  let currentUser: CurrentUser | null = null;

  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = await users.findById(payload.sub);
      if (user) {
        currentUser = { id: user.id, role: user.role };
      }
    }
  }

  let holidaySetPromise: Promise<Set<string>> | null = null;
  const getHolidaySet = (): Promise<Set<string>> => {
    holidaySetPromise ??= holidays.loadHolidaySet();
    return holidaySetPromise;
  };

  return {
    currentUser,
    services: {
      auth: new AuthService(users),
      ticket: new TicketService(tickets, users, comments),
      dashboard: new DashboardService(tickets, holidays),
    },
    repositories: { users, tickets, comments, holidays },
    getHolidaySet,
  };
}
