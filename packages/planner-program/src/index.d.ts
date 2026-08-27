/**
 * @fileoverview Main entry point for @kpss/planner-program.
 * Canonical Single Source of Truth for the 82-Day Study Program.
 */
import type { CanonicalMasterProgram, CanonicalMasterProgramDay } from "./types.js";
export * from "./types.js";
export * from "./canonical-data.js";
export declare const EXAM_DATE = "2026-10-04";
export declare const PROGRAM_FIRST_DATE = "2026-07-15";
export declare const TOTAL_PROGRAM_DAYS = 82;
export declare const TOTAL_PROGRAM_TASKS = 399;
export declare function getMasterProgram(): CanonicalMasterProgram;
export declare function getProgramSlice(startDate: string): CanonicalMasterProgramDay[];
export declare function getMasterProgramDay(dayNumber: number): CanonicalMasterProgramDay | null;
export declare function getMasterProgramDayByDate(date: string): CanonicalMasterProgramDay | null;
//# sourceMappingURL=index.d.ts.map