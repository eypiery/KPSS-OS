/**
 * @fileoverview Main entry point for @kpss/planner-program.
 * Canonical Single Source of Truth for the 82-Day Study Program.
 */

import { CANONICAL_MASTER_PROGRAM } from "./canonical-data.js";
import type { CanonicalMasterProgram, CanonicalMasterProgramDay } from "./types.js";

export * from "./types.js";
export * from "./canonical-data.js";

export const EXAM_DATE = "2026-10-04";
export const PROGRAM_FIRST_DATE = "2026-07-15";
export const TOTAL_PROGRAM_DAYS = 82;
export const TOTAL_PROGRAM_TASKS = 399;

export function getMasterProgram(): CanonicalMasterProgram {
  return CANONICAL_MASTER_PROGRAM;
}

export function getProgramSlice(startDate: string): CanonicalMasterProgramDay[] {
  const actualStart = startDate < PROGRAM_FIRST_DATE ? PROGRAM_FIRST_DATE : startDate;
  if (actualStart > EXAM_DATE) return [];
  return CANONICAL_MASTER_PROGRAM.days.filter(
    (d) => d.date >= actualStart && d.date <= EXAM_DATE,
  );
}

export function getMasterProgramDay(dayNumber: number): CanonicalMasterProgramDay | null {
  return CANONICAL_MASTER_PROGRAM.days.find((d) => d.dayNumber === dayNumber) ?? null;
}

export function getMasterProgramDayByDate(date: string): CanonicalMasterProgramDay | null {
  return CANONICAL_MASTER_PROGRAM.days.find((d) => d.date === date) ?? null;
}
