/**
 * @fileoverview W4-O — the LearnerHome READ MODEL (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"; PLATFORM_ARCHITECTURE
 * §R5–§R7): composes, for ONE learner, exactly the dashboard values `src/app/(app)/dashboard-data.ts` derives today by
 * fan-out — from this capability's own L4 rows of the five bound ordered sources, in ONE read-only REPEATABLE READ
 * transaction, as the `readApi.getLearnerHome` v1 response.
 *
 *  - Formulas: every rule is the ONE shared implementation in `@kpss/contracts` (`learner-home-metrics.ts`); this file only
 *    reads rows and feeds them in. The SQL filters are pre-filters only (a superset of what the shared rule keeps), so the
 *    shared functions stay the single decision point.
 *  - `today` is the Europe/Istanbul calendar date of the composition instant (the same `Intl` rule as `src/lib/trt-date.ts`).
 *  - Freshness (§R7): per source the applied watermark and stream state of the learner's checkpoint; a source with no
 *    checkpoint yet is reported `WARMING` at watermark 0 (nothing is guessed).
 *  - Warming (§R5.1): tiles are composed with the shared `composeLearnerHomeTiles`, so a tile whose source is WARMING — or
 *    every tile while the Preparation scope is unresolved — is `{ status: 'warming' }` and its rows are never even read.
 *  - Preparation scope (§R5.2): the learner's owner-stated Preparation is cached in `learner_home_preparations`, written only
 *    by {@link recordLearnerHomePreparation} from the runtime's own baseline resolution (on bootstrap, and by the runner's
 *    scope-repair duty for an attached learner without a scope — {@link listLearnersMissingPreparationScope}). The L4 source rows are keyed by
 *    learner only, so the scope is a gate: without a resolved Preparation no tile is served.
 *  - A learner behind the local anti-resurrection fence is reported `fenced` (the route answers 404); nothing is composed.
 *  - The composed response is checked with the contract predicate before it leaves (fail closed on any drift).
 */

import {
  LEARNER_HOME_SOURCE_NAMES,
  composeLearnerHomeTiles,
  compareExamsNewestFirst,
  computeLearnerHomeDisciplineScore,
  computeLearnerHomeProgramStart,
  computeStreakEndingAt,
  countDueReviewItems,
  deriveLearnerHomeExamTrend,
  deriveLearnerHomeWeekSummary,
  examTotalNet,
  isActiveProgramDay,
  isInLearnerHomeWeekWindow,
  isLearnerHomeResponse,
  isNeutralProgramDay,
  learnerHomeWeekWindow,
  selectActiveInsight,
  selectAtRiskReviewItems,
  type InsightSeverity,
  type LearnerHomeActiveInsight,
  type LearnerHomeResponse,
  type LearnerHomeSourceFreshness,
  type LearnerHomeSourceName,
  type LearnerHomeStreamState,
  type LearnerHomeTask,
  type LearnerHomeTileValues,
  type PlannerTaskStatus,
  type PlannerTaskType,
} from "@kpss/contracts";
import type postgres from "postgres";
import { acquireUserGuard, isUserFenced } from "./checkpoint-store.js";
import { InvalidProjectionInputError } from "./errors.js";
import { assertProjectionIdentity, isUuid, type L4Transaction, type ProjectionIdentity } from "./model.js";
import { assertProjectionVersionWritable, readActiveProjectionVersion } from "./projection-pointer.js";
import { LEARNER_HOME_PROJECTION } from "./study-session-source.js";

// ---------------------------------------------------------------------------------------------------------------------
// Europe/Istanbul calendar date
// ---------------------------------------------------------------------------------------------------------------------

const ISTANBUL_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });

/** "YYYY-MM-DD" of `now` in Europe/Istanbul — the dashboard's `trtToday` rule. */
export function istanbulCalendarDate(now: Date): string {
  return ISTANBUL_DATE.format(now);
}

// ---------------------------------------------------------------------------------------------------------------------
// Preparation scope cache (written by the bootstrap's baseline resolution only)
// ---------------------------------------------------------------------------------------------------------------------

export type PreparationScopeWrite = "recorded" | "cleared" | "fenced";

/**
 * Records the Preparation the Preparation OWNER stated for the learner (`preparationId`), or clears the cached scope when the
 * owner proved there is none (`null`). Takes the SHARED per-user guard and refuses a fenced learner, exactly like every other
 * L4 write, so a purge can never be undone by a late bootstrap. Idempotent; the newest owner answer wins. W4-T: like every
 * write of a projection version it first proves the version is still writable (active, or being built by a rebuild) under
 * the projection's shared version lock, so a stalled scope repair or bootstrap can never write a retired or cancelled version.
 */
export async function recordLearnerHomePreparation(
  sql: postgres.Sql,
  projection: ProjectionIdentity,
  userId: string,
  preparationId: string | null,
): Promise<PreparationScopeWrite> {
  assertProjectionIdentity(projection);
  if (!isUuid(userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  if (preparationId !== null && !isUuid(preparationId)) throw new InvalidProjectionInputError("the Preparation id must be a UUID or null");
  return sql.begin(async (tx) => {
    await assertProjectionVersionWritable(tx, projection);
    await acquireUserGuard(tx, userId);
    if (await isUserFenced(tx, userId)) return "fenced" as const;
    if (preparationId === null) {
      await tx`DELETE FROM learner_home_preparations WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
      return "cleared" as const;
    }
    await tx`
      INSERT INTO learner_home_preparations (projection_version, user_id, preparation_id)
      VALUES (${projection.version}, ${userId}::uuid, ${preparationId}::uuid)
      ON CONFLICT (projection_version, user_id) DO UPDATE SET
        preparation_id = EXCLUDED.preparation_id,
        resolved_at = now(),
        updated_at = now()
    `;
    return "recorded" as const;
  });
}

/** Upper bound of one scope-repair listing (the runner's per-sweep batch). */
export const MAX_SCOPE_REPAIR_BATCH = 500;
/** Upper bound on the exclusion list (the runner's backoff set). */
export const MAX_SCOPE_REPAIR_EXCLUSIONS = 50_000;

export interface MissingPreparationScopeQuery {
  readonly projection: ProjectionIdentity;
  readonly limit: number;
  /** Learners to skip (those the runner is currently backing off). */
  readonly excludeUserIds?: readonly string[];
}

/**
 * W4-O scope repair (finding: learners attached before the cache existed): the learners of this projection VERSION that
 * have at least one baseline-attached source but NO cached Preparation scope, oldest-attached first, never a fenced one.
 * The bootstrap writes the scope only while it attaches, so a learner whose sources were all attached before
 * `learner_home_preparations` existed (or whose owner answered NO_BASELINE since) would otherwise stay `warming` forever;
 * this is the runner's self-maintaining work list for re-resolving it (it leaves the list the moment the scope is recorded).
 */
export async function listLearnersMissingPreparationScope(sql: postgres.Sql, q: MissingPreparationScopeQuery): Promise<string[]> {
  assertProjectionIdentity(q.projection);
  if (!Number.isSafeInteger(q.limit) || q.limit < 1 || q.limit > MAX_SCOPE_REPAIR_BATCH) {
    throw new RangeError(`limit must be an integer from 1 to ${MAX_SCOPE_REPAIR_BATCH}`);
  }
  const exclude = (q.excludeUserIds ?? []).filter(isUuid).map((u) => u.toLowerCase());
  if (exclude.length > MAX_SCOPE_REPAIR_EXCLUSIONS) throw new RangeError(`at most ${MAX_SCOPE_REPAIR_EXCLUSIONS} exclusions`);
  const rows = await sql<{ user_id: string }[]>`
    SELECT c.user_id::text AS user_id
    FROM projection_checkpoints c
    WHERE c.projection_name = ${q.projection.name}
      AND c.projection_version = ${q.projection.version}
      AND c.baseline_attached = true
      AND c.user_id IS NOT NULL
      AND c.user_id::text NOT IN (SELECT jsonb_array_elements_text(${sql.json(exclude as never)}::jsonb))
      AND NOT EXISTS (SELECT 1 FROM learner_home_preparations p WHERE p.projection_version = c.projection_version AND p.user_id = c.user_id)
      AND NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = c.user_id)
    GROUP BY c.user_id
    ORDER BY min(c.updated_at), c.user_id
    LIMIT ${q.limit}
  `;
  return rows.map((r) => String(r.user_id).toLowerCase()).filter(isUuid);
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------------------------------

export interface ReadLearnerHomeOptions {
  /**
   * An explicit projection version (the W4-T rebuild validation reads both versions). Default: the version the read pointer
   * names (`projection_pointer`, W4-T), read INSIDE the composition's own snapshot — a cutover is seen whole or not at all.
   */
  readonly projection?: ProjectionIdentity;
  /** The composition instant (default: now). It fixes `asOf` and the Europe/Istanbul `today`. */
  readonly now?: Date;
}

export type LearnerHomeReadOutcome =
  | { readonly status: "ok"; readonly response: LearnerHomeResponse }
  /** The learner is behind the local anti-resurrection fence: nothing is composed. */
  | { readonly status: "fenced" };

/** The composed response failed the contract predicate (an L4 row outside the contract domain): never served. */
export class LearnerHomeContractViolationError extends Error {
  constructor() {
    super("the composed LearnerHome response does not satisfy the readApi.getLearnerHome v1 contract");
    this.name = "LearnerHomeContractViolationError";
  }
}

interface PlannerDayRow {
  readonly id: string;
  readonly date: string;
  readonly dayNumber: number;
  readonly phase: string;
  readonly isBuffer: boolean;
  readonly isRestDay: boolean;
}

interface PlannerTaskRow {
  readonly id: string;
  readonly dayId: string;
  readonly type: PlannerTaskType;
  readonly status: PlannerTaskStatus;
  readonly title: string;
  readonly targetQuestions: number | null;
  readonly carried: boolean;
  readonly sortOrder: number;
}

interface PlannerData {
  readonly days: readonly PlannerDayRow[];
  readonly tasks: readonly PlannerTaskRow[];
}

/** Questions answered per study date (`correct + wrong + blank` of the date's sessions). */
type QuestionsByDate = ReadonlyMap<string, number>;

interface ReviewItemRow {
  readonly id: string;
  readonly status: string;
  readonly nextReviewDate: string;
  readonly topicId: string | null;
}

interface InsightRow {
  readonly id: string;
  readonly status: string;
  readonly severity: InsightSeverity;
  readonly createdAt: string;
  readonly title: string;
  readonly body: string;
}

function str(value: unknown): string {
  return String(value);
}

function int(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new LearnerHomeContractViolationError();
  return n;
}

async function readFreshness(tx: L4Transaction, projection: ProjectionIdentity, userId: string): Promise<LearnerHomeSourceFreshness[]> {
  const rows = await tx<{ source_name: string; last_applied_sequence: string; stream_state: string }[]>`
    SELECT source_name, last_applied_sequence::text AS last_applied_sequence, stream_state
    FROM projection_checkpoints
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND user_id = ${userId}::uuid
  `;
  const bySource = new Map(rows.map((r) => [str(r.source_name), r]));
  return LEARNER_HOME_SOURCE_NAMES.map((source: LearnerHomeSourceName) => {
    const row = bySource.get(source);
    if (!row) return { source, watermark: 0, streamState: "WARMING" as const };
    return { source, watermark: int(row.last_applied_sequence), streamState: str(row.stream_state) as LearnerHomeStreamState };
  });
}

async function readPreparationScope(tx: L4Transaction, projection: ProjectionIdentity, userId: string): Promise<string | null> {
  const rows = await tx<{ preparation_id: string }[]>`
    SELECT preparation_id::text AS preparation_id FROM learner_home_preparations
    WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? null : str(rows[0].preparation_id);
}

async function readPlanner(tx: L4Transaction, version: number, userId: string): Promise<PlannerData> {
  const days = await tx<{ program_day_id: string; day_date: string; day_number: number; phase: string; is_buffer: boolean; is_rest_day: boolean }[]>`
    SELECT program_day_id::text AS program_day_id, to_char(day_date, 'YYYY-MM-DD') AS day_date, day_number, phase, is_buffer, is_rest_day
    FROM learner_home_planner_days
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
  `;
  const tasks = await tx<{
    task_id: string;
    program_day_id: string;
    task_type: string;
    status: string;
    title: string;
    target_questions: number | null;
    carried: boolean;
    sort_order: number;
  }[]>`
    SELECT task_id::text AS task_id, program_day_id::text AS program_day_id, task_type, status, title, target_questions, carried, sort_order
    FROM learner_home_planner_tasks
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
  `;
  return {
    days: days.map((d) => ({
      id: str(d.program_day_id),
      date: str(d.day_date),
      dayNumber: int(d.day_number),
      phase: str(d.phase),
      isBuffer: d.is_buffer === true,
      isRestDay: d.is_rest_day === true,
    })),
    tasks: tasks.map((t) => ({
      id: str(t.task_id),
      dayId: str(t.program_day_id),
      type: str(t.task_type) as PlannerTaskType,
      status: str(t.status) as PlannerTaskStatus,
      title: str(t.title),
      targetQuestions: t.target_questions === null ? null : int(t.target_questions),
      carried: t.carried === true,
      sortOrder: int(t.sort_order),
    })),
  };
}

async function readQuestionsByDate(tx: L4Transaction, version: number, userId: string, today: string): Promise<QuestionsByDate> {
  // the projector stores the study DATE as `completed_at` = that date at 00:00 UTC, so the UTC date IS the study date
  const rows = await tx<{ study_date: string; questions: string }[]>`
    SELECT to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS study_date,
           SUM(correct_count + wrong_count + blank_count)::text AS questions
    FROM learner_home_study_sessions
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
      AND completed_at < (${today}::date + 1)::timestamp AT TIME ZONE 'UTC'
    GROUP BY 1
  `;
  return new Map(rows.map((r) => [str(r.study_date), int(r.questions)]));
}

async function readReviewItems(tx: L4Transaction, version: number, userId: string, today: string): Promise<ReviewItemRow[]> {
  // pre-filter only (a superset): the shared `isReviewItemDue` decides
  const rows = await tx<{ review_item_id: string; status: string; next_review_date: string; topic_id: string | null }[]>`
    SELECT review_item_id::text AS review_item_id, status, to_char(next_review_date, 'YYYY-MM-DD') AS next_review_date, topic_id
    FROM learner_home_review_items
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid AND next_review_date <= ${today}::date
  `;
  return rows.map((r) => ({ id: str(r.review_item_id), status: str(r.status), nextReviewDate: str(r.next_review_date), topicId: r.topic_id === null ? null : str(r.topic_id) }));
}

/** Instants are rendered as RFC 3339 UTC with microseconds — the form the shared ordering helpers compare. */
async function readExamTotalNetsNewestFirst(tx: L4Transaction, version: number, userId: string): Promise<number[]> {
  const exams = await tx<{ exam_id: string; exam_date: string; created_at: string }[]>`
    SELECT exam_id::text AS exam_id, to_char(exam_date, 'YYYY-MM-DD') AS exam_date,
           to_char(exam_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
    FROM learner_home_exams
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
  `;
  const newest = exams
    .map((e) => ({ id: str(e.exam_id), date: str(e.exam_date), createdAt: str(e.created_at) }))
    .sort(compareExamsNewestFirst)
    .slice(0, 2);
  const totals: number[] = [];
  for (const exam of newest) {
    const results = await tx<{ net: string }[]>`
      SELECT net::text AS net FROM learner_home_exam_subject_results
      WHERE projection_version = ${version} AND user_id = ${userId}::uuid AND exam_id = ${exam.id}::uuid
    `;
    totals.push(examTotalNet(results.map((r) => Number(r.net))));
  }
  return totals;
}

async function readActiveInsightCandidates(tx: L4Transaction, version: number, userId: string): Promise<InsightRow[]> {
  // pre-filter only: the shared `selectActiveInsight` re-checks the status and orders
  const rows = await tx<{ insight_id: string; status: string; severity: string; created_at: string; title: string; body: string }[]>`
    SELECT insight_id::text AS insight_id, status, severity, title, body,
           to_char(insight_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
    FROM learner_home_insights
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid AND status = 'aktif'
  `;
  return rows.map((r) => ({
    id: str(r.insight_id),
    status: str(r.status),
    severity: str(r.severity) as InsightSeverity,
    createdAt: str(r.created_at),
    title: str(r.title),
    body: str(r.body),
  }));
}

/** A tile computer is only ever called when its sources were read; reaching a missing input is a composition bug. */
function loaded<T>(value: T | null): T {
  if (value === null) throw new Error("learner-home composition: a tile was computed from a source that was not read");
  return value;
}

/** The tile values, computed lazily from the rows that were read (pure; exported for the unit tests' edge cases). */
export function learnerHomeTileComputers(
  today: string,
  planner: PlannerData | null,
  questionsByDate: QuestionsByDate | null,
  reviewItems: readonly ReviewItemRow[] | null,
  examTotalNetsNewestFirst: readonly number[] | null,
  insights: readonly InsightRow[] | null,
): { readonly [K in keyof LearnerHomeTileValues]: () => LearnerHomeTileValues[K] } {
  const dayOf = (date: string): PlannerDayRow | undefined =>
    loaded(planner)
      .days.filter((d) => d.date === date)
      .sort((a, b) => a.dayNumber - b.dayNumber)[0];
  const tasksOf = (dayIds: ReadonlySet<string>): PlannerTaskRow[] => loaded(planner).tasks.filter((t) => dayIds.has(t.dayId));
  const questionsTargetOf = (tasks: readonly PlannerTaskRow[]): number =>
    tasks.reduce((sum, t) => (t.type === "soru_cozumu" && t.targetQuestions !== null ? sum + t.targetQuestions : sum), 0);

  return {
    todayTasks: (): LearnerHomeTask[] => {
      const day = dayOf(today);
      if (!day) return [];
      return tasksOf(new Set([day.id]))
        .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((t) => ({ id: t.id, title: t.title, type: t.type, status: t.status }));
    },
    programStart: () => {
      const first = [...loaded(planner).days].sort((a, b) => a.dayNumber - b.dayNumber)[0];
      return computeLearnerHomeProgramStart(first?.date ?? null, today);
    },
    weekSummary: () => {
      const window = learnerHomeWeekWindow(today);
      const weekTasks = tasksOf(new Set(loaded(planner).days.filter((d) => isInLearnerHomeWeekWindow(d.date, window)).map((d) => d.id)));
      let questionsActual = 0;
      for (const [date, questions] of loaded(questionsByDate)) if (isInLearnerHomeWeekWindow(date, window)) questionsActual += questions;
      return deriveLearnerHomeWeekSummary({
        tasksTotal: weekTasks.length,
        tasksCompleted: weekTasks.filter((t) => t.status === "tamamlandi").length,
        tasksCarried: weekTasks.filter((t) => t.carried).length,
        questionsTarget: questionsTargetOf(weekTasks),
        questionsActual,
      });
    },
    atRiskTopics: () => selectAtRiskReviewItems(loaded(reviewItems), today).map((item) => ({ id: item.id, topicId: item.topicId })),
    reviewQueueCount: () => countDueReviewItems(loaded(reviewItems), today),
    examTrend: () => deriveLearnerHomeExamTrend(loaded(examTotalNetsNewestFirst)),
    activeInsight: (): LearnerHomeActiveInsight | null => {
      const top = selectActiveInsight(loaded(insights));
      return top === null ? null : { id: top.id, title: top.title, body: top.body, severity: top.severity };
    },
    disciplineScore: () => {
      const day = dayOf(today);
      const tasks = day ? tasksOf(new Set([day.id])) : [];
      return computeLearnerHomeDisciplineScore({
        isNeutralDay: isNeutralProgramDay({ isBuffer: day?.isBuffer ?? false, isRestDay: day?.isRestDay ?? false, phase: day?.phase ?? null }),
        tasksTotal: tasks.length,
        tasksCompleted: tasks.filter((t) => t.status === "tamamlandi").length,
        questionsTarget: questionsTargetOf(tasks),
        questionsActual: loaded(questionsByDate).get(today) ?? 0,
      });
    },
    streak: () => {
      const completedDayIds = new Set(loaded(planner).tasks.filter((t) => t.status === "tamamlandi").map((t) => t.dayId));
      const days = loaded(planner)
        .days.filter((d) => d.date <= today)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.dayNumber - b.dayNumber));
      return computeStreakEndingAt(
        days.map((d) => ({
          isNeutralDay: isNeutralProgramDay({ isBuffer: d.isBuffer, isRestDay: d.isRestDay, phase: d.phase }),
          isActive: isActiveProgramDay({ hasCompletedTask: completedDayIds.has(d.id), questionsAnswered: loaded(questionsByDate).get(d.date) ?? 0 }),
        })),
      );
    },
  };
}

/**
 * Composes the learner's LearnerHome response in ONE read-only REPEATABLE READ transaction (one consistent snapshot of the
 * checkpoints, the Preparation scope and every source's rows). A source is read only when at least one of its tiles is served.
 */
export async function readLearnerHome(sql: postgres.Sql, userId: string, options: ReadLearnerHomeOptions = {}): Promise<LearnerHomeReadOutcome> {
  if (options.projection !== undefined) assertProjectionIdentity(options.projection);
  if (!isUuid(userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const now = options.now ?? new Date();
  const today = istanbulCalendarDate(now);

  return sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx): Promise<LearnerHomeReadOutcome> => {
    const projection: ProjectionIdentity = options.projection ?? {
      name: LEARNER_HOME_PROJECTION.name,
      version: await readActiveProjectionVersion(tx, LEARNER_HOME_PROJECTION.name, LEARNER_HOME_PROJECTION.version),
    };
    const version = projection.version;
    if (await isUserFenced(tx, userId)) return { status: "fenced" };
    const sources = await readFreshness(tx, projection, userId);
    const preparationId = await readPreparationScope(tx, projection, userId);
    const serves = (name: LearnerHomeSourceName): boolean =>
      preparationId !== null && sources.some((s) => s.source === name && s.streamState !== "WARMING");

    const planner = serves("planner.days") ? await readPlanner(tx, version, userId) : null;
    const questionsByDate = serves("progress.study_sessions") ? await readQuestionsByDate(tx, version, userId, today) : null;
    const reviewItems = serves("progress.review_items") ? await readReviewItems(tx, version, userId, today) : null;
    const examNets = serves("assessment.exams") ? await readExamTotalNetsNewestFirst(tx, version, userId) : null;
    const insights = serves("analytics.insights") ? await readActiveInsightCandidates(tx, version, userId) : null;

    const response: LearnerHomeResponse = {
      userId,
      preparationId,
      projectionVersion: version,
      asOf: now.toISOString(),
      today,
      sources,
      tiles: composeLearnerHomeTiles(
        sources,
        preparationId !== null,
        learnerHomeTileComputers(today, planner, questionsByDate, reviewItems, examNets, insights),
      ),
    };
    if (!isLearnerHomeResponse(response)) throw new LearnerHomeContractViolationError();
    return { status: "ok", response };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// W4-T: the rebuild validation's per-learner comparison of two versions
// ---------------------------------------------------------------------------------------------------------------------

/** EQUAL / DIFFERENT tiles and Preparation scope; IN_FLIGHT when a source's applied position or state differs; FENCED. */
export type LearnerHomeVersionComparison = "EQUAL" | "DIFFERENT" | "IN_FLIGHT" | "FENCED";

/**
 * Composes the learner's LearnerHome at BOTH versions with the same instant and compares what the dashboard would see (the
 * Preparation scope and the nine tiles). A learner whose sources are not at the same watermark and state in both versions is
 * still catching up (IN_FLIGHT) and is never reported as a mismatch. Read-only.
 */
export async function compareLearnerHomeVersions(
  sql: postgres.Sql,
  userId: string,
  fromVersion: number,
  toVersion: number,
  now: Date,
): Promise<LearnerHomeVersionComparison> {
  const name = LEARNER_HOME_PROJECTION.name;
  const current = await readLearnerHome(sql, userId, { projection: { name, version: fromVersion }, now });
  const next = await readLearnerHome(sql, userId, { projection: { name, version: toVersion }, now });
  if (current.status === "fenced" || next.status === "fenced") return "FENCED";
  const positions = (r: LearnerHomeResponse) => JSON.stringify(r.sources.map((s) => [s.source, s.watermark, s.streamState]));
  if (positions(current.response) !== positions(next.response)) return "IN_FLIGHT";
  const visible = (r: LearnerHomeResponse) => JSON.stringify({ preparationId: r.preparationId, tiles: r.tiles });
  return visible(current.response) === visible(next.response) ? "EQUAL" : "DIFFERENT";
}
