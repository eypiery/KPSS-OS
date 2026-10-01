/**
 * @fileoverview The declared PROJECTION-RELEVANT state of one study session and
 * the pure functions over it (W4-A). This is the exact field set carried by a
 * `study.session.changed` v1 payload and by a `progress.getStudySessionSnapshot`
 * v1 item: `studySessionId`, `date`, `subjectId`, `topicId`, `questionCount`,
 * `correct`, `wrong`, `blank`, `durationMin`. It deliberately excludes the planner
 * task link, the free-text source, the creation timestamp, any other column and
 * any Preparation data.
 *
 * Pure: no I/O. The repository reads rows, maps them here, and the importBackup
 * net-difference is computed here deterministically.
 */

import type { StudySessionProjectionState } from "@kpss/contracts";

/**
 * Map a `study_sessions` row to the declared projection state. Every state read
 * selects `id, date::text AS date, subject_id, topic_id, question_count, correct,
 * wrong, blank, duration_min` — `date::text`, never a driver `Date`. Fails closed if `date` is not already the text
 * `YYYY-MM-DD` (a driver `Date` object is never guessed at).
 */
export function studySessionStateFromRow(row: Record<string, unknown>): StudySessionProjectionState {
  if (typeof row.date !== "string") {
    throw new Error("studySessionStateFromRow: `date` must be selected as text (date::text)");
  }
  return {
    studySessionId: String(row.id),
    date: row.date,
    subjectId: String(row.subject_id),
    topicId: String(row.topic_id),
    questionCount: Number(row.question_count),
    correct: Number(row.correct),
    wrong: Number(row.wrong),
    blank: Number(row.blank),
    durationMin: row.duration_min === null || row.duration_min === undefined ? null : Number(row.duration_min),
  };
}

/** Exact equality of the declared projection state. */
export function studySessionStatesEqual(a: StudySessionProjectionState, b: StudySessionProjectionState): boolean {
  return (
    a.studySessionId.toLowerCase() === b.studySessionId.toLowerCase() &&
    a.date === b.date &&
    a.subjectId === b.subjectId &&
    a.topicId === b.topicId &&
    a.questionCount === b.questionCount &&
    a.correct === b.correct &&
    a.wrong === b.wrong &&
    a.blank === b.blank &&
    a.durationMin === b.durationMin
  );
}

/** One session whose authoritative state changed: its state-after, or its LAST state when removed. */
export interface StudySessionStateChange {
  readonly state: StudySessionProjectionState;
  readonly deleted: boolean;
}

/**
 * The deterministic NET DIFFERENCE between the learner's authoritative sessions
 * BEFORE and AFTER an import transaction:
 *
 *   - in `before` only            -> removed   (`deleted: true`, the LAST state = `before`)
 *   - in `after` only             -> added     (`deleted: false`, the new state)
 *   - in both, state differs      -> changed   (`deleted: false`, the new state)
 *   - in both, state identical    -> unchanged (NOTHING is emitted)
 *
 * The result is sorted by `studySessionId` ascending (lower-cased canonical text =
 * PostgreSQL `uuid` byte order) so the learner stream sequences an import allocates
 * are assigned in a stable, reproducible order. Each input list must hold unique ids.
 */
export function computeStudySessionNetDifference(
  before: readonly StudySessionProjectionState[],
  after: readonly StudySessionProjectionState[],
): StudySessionStateChange[] {
  const key = (s: StudySessionProjectionState): string => s.studySessionId.toLowerCase();
  const beforeById = new Map<string, StudySessionProjectionState>();
  for (const s of before) {
    if (beforeById.has(key(s))) throw new Error("computeStudySessionNetDifference: duplicate id in `before`");
    beforeById.set(key(s), s);
  }
  const afterById = new Map<string, StudySessionProjectionState>();
  for (const s of after) {
    if (afterById.has(key(s))) throw new Error("computeStudySessionNetDifference: duplicate id in `after`");
    afterById.set(key(s), s);
  }

  const changes: StudySessionStateChange[] = [];
  for (const [id, prev] of beforeById) {
    const next = afterById.get(id);
    if (!next) changes.push({ state: prev, deleted: true });
    else if (!studySessionStatesEqual(prev, next)) changes.push({ state: next, deleted: false });
  }
  for (const [id, next] of afterById) {
    if (!beforeById.has(id)) changes.push({ state: next, deleted: false });
  }
  changes.sort((x, y) => {
    const a = key(x.state);
    const b = key(y.state);
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return changes;
}
