/**
 * @fileoverview Europe/Istanbul (TRT, UTC+3 year-round) calendar-date helpers.
 * Mirrors the Planner service `IstanbulPlannerClock` so Next and the Planner API
 * agree on "today" without an extra round-trip.
 */

const TRT_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" for the current instant in Europe/Istanbul. */
export function trtToday(now: Date = new Date()): string {
  return TRT_FORMATTER.format(now);
}

/** Whole calendar days from `fromDate` to `toDate` (both "YYYY-MM-DD"). */
export function daysBetween(fromDate: string, toDate: string): number {
  return Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000);
}
