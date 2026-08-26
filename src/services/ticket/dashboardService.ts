import { DateTime } from "luxon";
import type { TicketRepository } from "../../repositories/ticketRepository.js";
import type { HolidayRepository } from "../../repositories/holidayRepository.js";
import { calculateSLAInfo } from "../sla/slaEngine.js";
import { config } from "../../config.js";

export interface TicketDashboard {
  openTickets: number;
  inProgressTickets: number;
  atRiskTickets: number;
  breachedTickets: number;
}

export class DashboardService {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly holidays: HolidayRepository,
  ) {}

  async getDashboard(): Promise<TicketDashboard> {
    const [openTickets, inProgressTickets, activeTickets, holidaySet] = await Promise.all([
      this.tickets.countByStatus("OPEN"),
      this.tickets.countByStatus("IN_PROGRESS"),
      this.tickets.findAllActive(),
      this.holidays.loadHolidaySet(),
    ]);

    const now = DateTime.now().setZone(config.businessTimezone);

    let atRiskTickets = 0;
    let breachedTickets = 0;

    for (const ticket of activeTickets) {
      const info = calculateSLAInfo(
        {
          priority: ticket.priority,
          createdAt: DateTime.fromJSDate(ticket.createdAt).setZone(config.businessTimezone),
          firstResponseAt: ticket.firstResponseAt
            ? DateTime.fromJSDate(ticket.firstResponseAt).setZone(config.businessTimezone)
            : null,
          resolvedAt: ticket.resolvedAt
            ? DateTime.fromJSDate(ticket.resolvedAt).setZone(config.businessTimezone)
            : null,
        },
        holidaySet,
        now,
      );

      const states = [info.firstResponseState, info.resolutionState];
      if (states.includes("BREACHED")) {
        breachedTickets += 1;
      } else if (states.includes("AT_RISK")) {
        atRiskTickets += 1;
      }
    }

    return { openTickets, inProgressTickets, atRiskTickets, breachedTickets };
  }
}
