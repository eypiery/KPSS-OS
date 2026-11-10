/**
 * @fileoverview W4-L D6 (docs/architecture/W4L_PLANNER_SOURCE.md §6.1) — 100 tasks per program day is a DOMAIN rule,
 * not an event-time accident. One `planner.day.changed` v1 event carries a day's complete task list (at most
 * `PLANNER_DAY_MAX_TASKS`), so every write path that ADDS tasks to a day enforces the same bound inside its own
 * transaction, before any insert:
 *
 *  - `appendTask` refuses the 101st task (409 CONFLICT with the typed detail `PLANNER_DAY_TASK_LIMIT_REACHED`);
 *  - `importProgram` refuses a payload day with more than 100 tasks (400, before any write) and a merge that would
 *    push an existing day past the bound (409, the import rolls back);
 *  - carry-over (nightly closing and rest-day carry) moves only as many tasks as fit; the rest stay `bekliyor` in
 *    their own day (never marked `devredildi`).
 *
 * The count is over ALL of a day's tasks whatever their status — the event carries all of them.
 */

import { PLANNER_DAY_MAX_TASKS } from "@kpss/contracts";

/** The maximum number of tasks one program day may hold (the contract's per-day maximum). */
export const PLANNER_DAY_TASK_LIMIT: number = PLANNER_DAY_MAX_TASKS;

/** The stable typed error-detail code of a refused day-capacity write. */
export const PLANNER_DAY_TASK_LIMIT_REACHED = "PLANNER_DAY_TASK_LIMIT_REACHED" as const;

/** A write would leave a program day with more than `PLANNER_DAY_TASK_LIMIT` tasks. */
export class PlannerDayTaskLimitError extends Error {
  readonly code = PLANNER_DAY_TASK_LIMIT_REACHED;
  readonly limit = PLANNER_DAY_TASK_LIMIT;

  constructor(readonly programDayId: string) {
    super(`Bir program gününde en fazla ${PLANNER_DAY_TASK_LIMIT} görev olabilir.`);
    this.name = "PlannerDayTaskLimitError";
  }
}

/** How many more tasks a day that currently holds `currentTaskCount` tasks can take (never negative). */
export function remainingDayTaskCapacity(currentTaskCount: number): number {
  return Math.max(0, PLANNER_DAY_TASK_LIMIT - currentTaskCount);
}

/** `true` when an import payload day carries more tasks than one day may hold. */
export function exceedsDayTaskLimit(taskCount: number): boolean {
  return taskCount > PLANNER_DAY_TASK_LIMIT;
}
