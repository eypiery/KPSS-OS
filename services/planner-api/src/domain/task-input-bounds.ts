/**
 * @fileoverview W4-L D1 — the Planner-side guard for the task fields the `planner.day.changed` v1 contract bounds
 * (docs/architecture/W4L_PLANNER_SOURCE.md §6 / §6.1): `title` 1–200 Unicode code points, `subjectKey` / `topicKey` at
 * most 128 (D5). Every HTTP entry point that accepts these fields (append, import) checks them BEFORE any write, so a caller
 * gets a 400 instead of a server error when the event is materialized (and the write rolled back).
 *
 * Lengths are counted in code points — the JSON Schema `maxLength` measure the contract predicates use — never in
 * UTF-16 code units.
 */

import {
  PLANNER_TASK_CATALOG_KEY_MAX_LENGTH,
  PLANNER_TASK_TITLE_MAX_LENGTH,
  PLANNER_TASK_TITLE_MIN_LENGTH,
} from "@kpss/contracts";

function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** `null` when `title` is acceptable, otherwise the user-facing reason (Turkish, like the other route messages). */
export function plannerTaskTitleProblem(title: unknown): string | null {
  if (typeof title !== "string" || title.trim().length === 0) return "title zorunludur.";
  const length = codePointLength(title);
  if (length < PLANNER_TASK_TITLE_MIN_LENGTH) return "title zorunludur.";
  if (length > PLANNER_TASK_TITLE_MAX_LENGTH) return `title en fazla ${PLANNER_TASK_TITLE_MAX_LENGTH} karakter olabilir.`;
  return null;
}

/** `null` when the optional catalog key (`subjectKey` / `topicKey`) is acceptable, otherwise the reason. */
export function plannerTaskCatalogKeyProblem(field: "subjectKey" | "topicKey", value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return `${field} metin olmalıdır.`;
  if (codePointLength(value) > PLANNER_TASK_CATALOG_KEY_MAX_LENGTH) {
    return `${field} en fazla ${PLANNER_TASK_CATALOG_KEY_MAX_LENGTH} karakter olabilir.`;
  }
  return null;
}

/** The first bound violation of one task input (title, then the keys), or `null`. */
export function plannerTaskInputProblem(task: { title?: unknown; subjectKey?: unknown; topicKey?: unknown }): string | null {
  return (
    plannerTaskTitleProblem(task.title) ??
    plannerTaskCatalogKeyProblem("subjectKey", task.subjectKey) ??
    plannerTaskCatalogKeyProblem("topicKey", task.topicKey)
  );
}
