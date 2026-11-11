/**
 * @fileoverview Node RUNTIME validators + constants of the W3-N1 `migration.getLegacyLearnerStateEvidence` v1 query
 * (`contracts/schema/queries/migration.get-legacy-learner-state-evidence.v1.json`; MIGRATION_ROADMAP §M13.4).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones — nothing is hand-copied
 * here. This module is the small strict runtime counterpart (the same runtime-guard pattern as the other W4 query contracts), parity-locked
 * to the schema and the golden fixture in `src/__tests__/legacy-learner-state-evidence-contract.test.ts` and typed against
 * the generated contract in `neutral-parity.ts`.
 *
 * Reader policy = the contract's `tolerant-reader`: every required field and invariant is strict (strict UUIDs, a known
 * owner, non-empty duplicate-free dataset labels in canonical order that belong to the owner, strictly ascending learners,
 * a cursor consistent with the page), while unknown additional fields are tolerated and ignored.
 */

import type {
  GetLegacyLearnerStateEvidenceRequest,
  GetLegacyLearnerStateEvidenceResponse,
  LegacyLearnerStateDataset,
  LegacyLearnerStateEvidence,
  LegacyLearnerStateOwner,
} from "./generated/index.js";

export type {
  GetLegacyLearnerStateEvidenceRequest,
  GetLegacyLearnerStateEvidenceResponse,
  LegacyLearnerStateDataset,
  LegacyLearnerStateEvidence,
  LegacyLearnerStateOwner,
};

/** The canonical dataset order — exactly the Spring `LegacyLearnerStateDataset` enum order. */
export const LEGACY_LEARNER_STATE_DATASETS = [
  "USER_TOPIC_PROGRESS",
  "STUDY_SESSIONS",
  "WRONG_ANSWERS",
  "SR_ITEMS",
  "SR_REVIEWS",
  "PROGRAM_DAYS",
  "TASKS",
  "EXAMS",
  "EXAM_SUBJECT_RESULTS",
  "EXAM_TOPIC_RESULTS",
] as const satisfies readonly LegacyLearnerStateDataset[];

export const LEGACY_LEARNER_STATE_OWNERS = ["progress", "planner", "assessment"] as const satisfies readonly LegacyLearnerStateOwner[];

/** Which labels each owner may report (an owner never reports another owner's dataset). */
export const LEGACY_LEARNER_STATE_DATASETS_BY_OWNER = {
  progress: ["USER_TOPIC_PROGRESS", "STUDY_SESSIONS", "WRONG_ANSWERS", "SR_ITEMS", "SR_REVIEWS"],
  planner: ["PROGRAM_DAYS", "TASKS"],
  assessment: ["EXAMS", "EXAM_SUBJECT_RESULTS", "EXAM_TOPIC_RESULTS"],
} as const satisfies Record<LegacyLearnerStateOwner, readonly LegacyLearnerStateDataset[]>;

export const LEGACY_LEARNER_STATE_EVIDENCE_MAX_LIMIT = 500;

/** The owners' route paths (one per owner, same contract). */
export const LEGACY_LEARNER_STATE_EVIDENCE_PATHS = {
  progress: "/v1/internal/progress/learner-state-evidence",
  planner: "/v1/internal/planner/learner-state-evidence",
  assessment: "/v1/internal/exams/learner-state-evidence",
} as const satisfies Record<LegacyLearnerStateOwner, string>;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** PostgreSQL `uuid` order = canonical lowercase hyphenated text order (the Spring `LearnerOrdering`). */
export function compareLearnerIds(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

export function isLegacyLearnerStateEvidenceLimit(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= LEGACY_LEARNER_STATE_EVIDENCE_MAX_LIMIT;
}

export function isLegacyLearnerStateOwner(value: unknown): value is LegacyLearnerStateOwner {
  return typeof value === "string" && (LEGACY_LEARNER_STATE_OWNERS as readonly string[]).includes(value);
}

export function isLegacyLearnerStateDataset(value: unknown): value is LegacyLearnerStateDataset {
  return typeof value === "string" && (LEGACY_LEARNER_STATE_DATASETS as readonly string[]).includes(value);
}

/** True iff `value` is a valid request: optional strict-UUID `afterUserId`, optional integer `limit` 1–500. */
export function isGetLegacyLearnerStateEvidenceRequest(value: unknown): value is GetLegacyLearnerStateEvidenceRequest {
  if (!isPlainObject(value)) return false;
  if (value.afterUserId !== undefined && !isUuid(value.afterUserId)) return false;
  if (value.limit !== undefined && !isLegacyLearnerStateEvidenceLimit(value.limit)) return false;
  return true;
}

/** Sorts + de-duplicates labels into the canonical enum order (used by owners when assembling a page). */
export function canonicalDatasetOrder(datasets: Iterable<LegacyLearnerStateDataset>): LegacyLearnerStateDataset[] {
  const present = new Set(datasets);
  return LEGACY_LEARNER_STATE_DATASETS.filter((d) => present.has(d));
}

function isEvidenceFor(owner: LegacyLearnerStateOwner, value: unknown): value is LegacyLearnerStateEvidence {
  if (!isPlainObject(value) || !isUuid(value.userId) || !Array.isArray(value.datasets)) return false;
  const datasets = value.datasets as unknown[];
  if (datasets.length < 1) return false;
  const allowed: readonly string[] = LEGACY_LEARNER_STATE_DATASETS_BY_OWNER[owner];
  if (!datasets.every((d) => isLegacyLearnerStateDataset(d) && allowed.includes(d))) return false;
  const canonical = canonicalDatasetOrder(datasets as LegacyLearnerStateDataset[]);
  return canonical.length === datasets.length && canonical.every((d, i) => d === datasets[i]);
}

/**
 * True iff `value` is a valid response: a known owner, learners strictly ascending (uuid order) with valid evidence that
 * belongs to that owner, and `nextAfterUserId` either `null` or exactly the last learner of a non-empty page.
 */
export function isGetLegacyLearnerStateEvidenceResponse(value: unknown): value is GetLegacyLearnerStateEvidenceResponse {
  if (!isPlainObject(value) || !isLegacyLearnerStateOwner(value.owner) || !Array.isArray(value.learners)) return false;
  const owner = value.owner;
  const learners = value.learners as unknown[];
  if (learners.length > LEGACY_LEARNER_STATE_EVIDENCE_MAX_LIMIT) return false;
  for (let i = 0; i < learners.length; i++) {
    if (!isEvidenceFor(owner, learners[i])) return false;
    if (i > 0 && compareLearnerIds((learners[i - 1] as LegacyLearnerStateEvidence).userId, (learners[i] as LegacyLearnerStateEvidence).userId) >= 0) {
      return false;
    }
  }
  if (value.nextAfterUserId === null) return true;
  if (!isUuid(value.nextAfterUserId) || learners.length === 0) return false;
  return compareLearnerIds(value.nextAfterUserId, (learners[learners.length - 1] as LegacyLearnerStateEvidence).userId) === 0;
}

/**
 * Owner-side page assembly from `(userId, dataset)` rows of the first `limit` learners after the cursor: groups, orders
 * learners (uuid order) and labels (canonical), and sets `nextAfterUserId` only for a FULL page. Throws on a label that
 * does not belong to the owner (a wiring bug must never leak another dataset name).
 */
export function assembleLegacyLearnerStateEvidencePage(
  owner: LegacyLearnerStateOwner,
  rows: Iterable<{ userId: string; dataset: string }>,
  limit: number,
): GetLegacyLearnerStateEvidenceResponse {
  const allowed: readonly string[] = LEGACY_LEARNER_STATE_DATASETS_BY_OWNER[owner];
  const byUser = new Map<string, Set<LegacyLearnerStateDataset>>();
  for (const row of rows) {
    if (!isUuid(row.userId)) throw new Error("learner-state evidence row carries a non-UUID user id");
    if (!allowed.includes(row.dataset)) throw new Error(`dataset ${row.dataset} does not belong to owner ${owner}`);
    const userId = row.userId.toLowerCase();
    const set = byUser.get(userId) ?? new Set<LegacyLearnerStateDataset>();
    set.add(row.dataset as LegacyLearnerStateDataset);
    byUser.set(userId, set);
  }
  const learners = [...byUser.entries()]
    .sort(([a], [b]) => compareLearnerIds(a, b))
    .slice(0, limit)
    // a learner is only grouped once it has a label, so the canonical list is never empty
    .map(([userId, datasets]) => ({ userId, datasets: canonicalDatasetOrder(datasets) as LegacyLearnerStateEvidence["datasets"] }));
  const nextAfterUserId = learners.length === limit && learners.length > 0 ? learners[learners.length - 1].userId : null;
  return { owner, learners, nextAfterUserId };
}
