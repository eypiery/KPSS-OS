/**
 * @fileoverview Authoritative Europe/Istanbul calendar date helper.
 * Provides timezone-accurate YYYY-MM-DD representation for Turkey time.
 */

export function getIstanbulDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}
