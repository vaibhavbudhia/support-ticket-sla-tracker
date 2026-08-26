import type { Holiday, PrismaClient } from "@prisma/client";
import { DateTime } from "luxon";
import { holidayKey } from "../services/sla/businessHours.js";

export class HolidayRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly businessTimezone: string,
  ) {}

  findAll(): Promise<Holiday[]> {
    return this.db.holiday.findMany({ orderBy: { date: "asc" } });
  }

  create(data: { date: Date; name: string }): Promise<Holiday> {
    return this.db.holiday.create({ data });
  }

  /**
   * Loads all configured holidays as a Set of "yyyy-MM-dd" keys in the business
   * timezone, ready to hand to the SLA engine. Re-queried per request/test - the
   * table is tiny, so no extra caching layer is needed for this assignment's scope.
   */
  async loadHolidaySet(): Promise<Set<string>> {
    const holidays = await this.findAll();
    const keys = holidays.map((holiday) =>
      holidayKey(DateTime.fromJSDate(holiday.date, { zone: "utc" }).setZone(this.businessTimezone, { keepLocalTime: true })),
    );
    return new Set(keys);
  }
}
