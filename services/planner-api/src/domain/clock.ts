/**
 * @fileoverview Authoritative Clock interface and Istanbul Date Implementation.
 * Enforces Europe/Istanbul calendar date for all Planner operations.
 */

export interface IPlannerClock {
  getToday(): string; // Format: "YYYY-MM-DD" in Europe/Istanbul timezone
  now(): Date;
}

export class IstanbulPlannerClock implements IPlannerClock {
  private readonly formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  getToday(): string {
    return this.formatter.format(new Date());
  }

  now(): Date {
    return new Date();
  }
}

export class MockPlannerClock implements IPlannerClock {
  constructor(private currentDateStr: string = "2026-07-15") {}

  setToday(dateStr: string): void {
    this.currentDateStr = dateStr;
  }

  getToday(): string {
    return this.currentDateStr;
  }

  now(): Date {
    return new Date(`${this.currentDateStr}T12:00:00Z`);
  }
}
