/**
 * @fileoverview W10-A1 — the coach's "today" (WAVE10 D-W10-7).
 *
 * "Today" is the Europe/Istanbul calendar date, the same semantics as Core's `app_today()`
 * (`(now() at time zone 'Europe/Istanbul')::date`) and the same `Intl` method as
 * `services/progress-api/src/domain/istanbul-clock.ts`. ai-api computes it itself (no Core DB read) and passes it to
 * progress explicitly as `today=` — fixing C8 (progress-api otherwise falls back to the UTC date) in this path only.
 */

const ISTANBUL_DATE_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Europe/Istanbul calendar date of `now` as `YYYY-MM-DD`. */
export function istanbulDate(now: Date): string {
  return ISTANBUL_DATE_FORMAT.format(now);
}

/** A clock: returns the current instant. Injected so tests pin time. */
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
