/**
 * @fileoverview W8-K — the TypeScript INDEPENDENT recomputation of checks 1-3 of the §M33 Planner reconciliation
 * (WAVE8_EXECUTION_BRIEF §4 W8-K: "`expected-planner-state.ts` recomputes checks 1-3 in TS"). From the same legacy
 * baseline learners (`planner.get-planner-baseline` v1 wire shape) and the same Spring-side state the Java
 * `PlannerParityReconciler` reads (apply cursor, backfill checkpoint, incident count, mirror rows, sealed records,
 * post-seal counts), it recomputes per learner: the position gate, check 1 (active state: id sets, stored and recomputed
 * row digests, kept raw text against its digest, baseline integrity), check 2 (the T11 carryover ledger, link kinds
 * included, its legacy anomaly counts and `restDayResets` — informational) and check 3 (sealed history at the T7 seal
 * point), plus the verdict over those checks. The result must equal the Java `independentProjection()` exactly.
 *
 * Independent on purpose: the ledger and the checks are re-implemented here from the brief (T7, T11, C19), not
 * translated from the Java classes; the only shared code is the published row-digest contract (`planner.row-digest.v1`).
 *
 * Pure: no SQL text, no database client, no environment read, no I/O, no clock (`asOf` is an input). It derives no id.
 */

import {
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  computeTextDigest,
  plannerBaselineProgramDayRowState,
  plannerBaselineTaskRowState,
  plannerCanonicalSha256,
  type PlannerBaselineLearner,
  type PlannerBaselineProgramDay,
  type PlannerBaselineTask,
  type TextDigest,
} from "@kpss/contracts";

// ---------------------------------------------------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------------------------------------------------

/** A mirror day / task: the baseline row form plus the row's `source_position` (never used for the position gate). */
export type PlannerMirrorDay = PlannerBaselineProgramDay & { readonly sourcePosition: number };
export type PlannerMirrorTask = PlannerBaselineTask & { readonly sourcePosition: number };

export type PlannerCursorStatus = "OPEN" | "HOLDING" | "HALTED";
export type PlannerCheckpointStatus = "IN_PROGRESS" | "COMPLETED" | "REJECTED";
export type PlannerRejectionReason = "NO_BASELINE" | "ELIGIBILITY_NOT_ESTABLISHED" | "INELIGIBLE" | "INTEGRITY_VIOLATION";

export interface PlannerSealedRecordInput {
  readonly legacyDayId: string;
  readonly dayDateToken: string;
  readonly closedAtToken: string;
  readonly sealOrigin: string;
  readonly dayRowSha256: string;
  readonly taskSetSha256: string;
  readonly taskCount: number;
}

/** The Spring side of one learner. */
export interface PlannerSpringSide {
  readonly cursor: { readonly appliedSequence: number; readonly status: PlannerCursorStatus } | null;
  /** The learner's checkpoint of the reconciled backfill run (`plannerFactStream` = its watermark). */
  readonly checkpoint: { readonly status: PlannerCheckpointStatus; readonly rejectionReason: PlannerRejectionReason | null; readonly plannerFactStream: number } | null;
  readonly incidents: number;
  readonly mirrorDays: readonly PlannerMirrorDay[];
  readonly mirrorTasks: readonly PlannerMirrorTask[];
  readonly sealedRecords: readonly PlannerSealedRecordInput[];
  readonly postSealCounts: Readonly<Record<string, number>>;
}

export interface PlannerReconciliationInput {
  readonly asOf: string;
  readonly learners: ReadonlyArray<{ readonly baseline: PlannerBaselineLearner; readonly spring: PlannerSpringSide }>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Output (the Java `PlannerParityReport.independentProjection()` shape)
// ---------------------------------------------------------------------------------------------------------------------

/** The check order of the Java `Check` enum (findings sort by it first). */
export const PLANNER_PARITY_CHECKS = ["POSITION", "SHADOW", "ACTIVE_STATE", "LEDGER", "SEALED_HISTORY", "PROGRAM_OUTPUT", "DECISION_REPLAY"] as const;
export type PlannerParityCheck = (typeof PLANNER_PARITY_CHECKS)[number];

export const PLANNER_LEDGER_ANOMALY_KINDS = [
  "CARRIED_OUT_WITHOUT_CHILD",
  "LINK_OF_NEITHER_KIND",
  "LINK_PARENT_MISSING",
  "PARENT_NOT_CARRIED_OUT",
  "TASK_DAY_MISSING",
] as const;
export type PlannerLedgerAnomalyKind = (typeof PLANNER_LEDGER_ANOMALY_KINDS)[number];

export interface PlannerParityFinding {
  readonly check: PlannerParityCheck;
  readonly code: string;
  readonly ref: string;
}

export interface PlannerLedgerInfo {
  readonly carriedOut: number;
  readonly carryoverLinks: number;
  readonly restDayLinks: number;
  readonly blocked: number;
  readonly blockedDateUnknown: number;
  readonly restDayResets: number;
  readonly legacyAnomalies: Record<PlannerLedgerAnomalyKind, number>;
}

export interface PlannerSealedInfo {
  readonly legacySealedDays: number;
  readonly records: number;
  readonly postSealChanges: number;
  readonly daysWithPostSealChanges: number;
}

export type PlannerLearnerStatus = "CLEAN" | "DRIFT" | "NOT_COMPARED";
export type PlannerParityVerdict = "CLEAN" | "DRIFT" | "NOT_COMPARED" | "NO_COMPARABLE_LEARNERS";

export interface PlannerLearnerProjection {
  readonly userId: string;
  readonly status: PlannerLearnerStatus;
  readonly notComparedReason: string | null;
  readonly appliedPosition: number | null;
  readonly pagePosition: number;
  readonly findings: PlannerParityFinding[];
  readonly ledger: PlannerLedgerInfo | null;
  readonly sealed: PlannerSealedInfo | null;
}

export interface PlannerReconciliationProjection {
  readonly asOf: string;
  readonly verdict: PlannerParityVerdict;
  readonly learners: PlannerLearnerProjection[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------------------------------

/** UTF-16 code-unit order (the Java `String.compareTo` order). */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortFindings(findings: PlannerParityFinding[]): PlannerParityFinding[] {
  const seen = new Map<string, PlannerParityFinding>();
  for (const f of findings) seen.set(`${f.check}\u0000${f.code}\u0000${f.ref}`, f);
  return [...seen.values()].sort(
    (x, y) => PLANNER_PARITY_CHECKS.indexOf(x.check) - PLANNER_PARITY_CHECKS.indexOf(y.check) || cmp(x.code, y.code) || cmp(x.ref, y.ref),
  );
}

function sameDigest(raw: string | null, digest: TextDigest | null): boolean {
  if (raw === null) return true;
  if (digest === null) return false;
  const d = computeTextDigest(raw);
  return d.sha256 === digest.sha256 && d.length === digest.length;
}

const dayRef = (id: string) => `day:${id}`;
const taskRef = (id: string) => `task:${id}`;
const userRef = (id: string) => `user:${id}`;

// ---------------------------------------------------------------------------------------------------------------------
// Check 1 — active state
// ---------------------------------------------------------------------------------------------------------------------

export function activeStateFindings(learner: PlannerBaselineLearner, spring: PlannerSpringSide): PlannerParityFinding[] {
  const u = learner.userId;
  const out: PlannerParityFinding[] = [];
  const add = (code: string, ref: string) => out.push({ check: "ACTIVE_STATE", code, ref });
  const legacyDays = new Map(learner.days.map((d) => [d.programDayId, d]));
  const legacyTasks = new Map(learner.tasks.map((t) => [t.taskId, t]));
  for (const d of learner.days) {
    if (computePlannerProgramDayRowSha256(plannerBaselineProgramDayRowState(u, d)) !== d.rowSha256) add("BASELINE_ROW_DIGEST_INVALID", dayRef(d.programDayId));
  }
  for (const t of learner.tasks) {
    if (computePlannerTaskRowSha256(plannerBaselineTaskRowState(u, t)) !== t.rowSha256) add("BASELINE_ROW_DIGEST_INVALID", taskRef(t.taskId));
  }
  const springDayIds = new Set<string>();
  for (const m of spring.mirrorDays) {
    springDayIds.add(m.programDayId);
    const legacy = legacyDays.get(m.programDayId);
    if (!legacy) {
      add("MIRROR_ROW_EXTRA", dayRef(m.programDayId));
      continue;
    }
    if (m.rowSha256 !== legacy.rowSha256) add("ROW_SHA256_MISMATCH", dayRef(m.programDayId));
    if (computePlannerProgramDayRowSha256(plannerBaselineProgramDayRowState(u, m)) !== m.rowSha256) add("MIRROR_ROW_STATE_MISMATCH", dayRef(m.programDayId));
    if (!sameDigest(m.note, m.noteDigest) || !sameDigest(m.editNote, m.editNoteDigest)) add("MIRROR_TEXT_DIGEST_MISMATCH", dayRef(m.programDayId));
  }
  for (const id of legacyDays.keys()) if (!springDayIds.has(id)) add("MIRROR_ROW_MISSING", dayRef(id));
  const springTaskIds = new Set<string>();
  for (const m of spring.mirrorTasks) {
    springTaskIds.add(m.taskId);
    const legacy = legacyTasks.get(m.taskId);
    if (!legacy) {
      add("MIRROR_ROW_EXTRA", taskRef(m.taskId));
      continue;
    }
    if (m.rowSha256 !== legacy.rowSha256) add("ROW_SHA256_MISMATCH", taskRef(m.taskId));
    if (computePlannerTaskRowSha256(plannerBaselineTaskRowState(u, m)) !== m.rowSha256) add("MIRROR_ROW_STATE_MISMATCH", taskRef(m.taskId));
    if (!sameDigest(m.title, m.titleDigest) || !sameDigest(m.cancelNote, m.cancelNoteDigest)) add("MIRROR_TEXT_DIGEST_MISMATCH", taskRef(m.taskId));
  }
  for (const id of legacyTasks.keys()) if (!springTaskIds.has(id)) add("MIRROR_ROW_MISSING", taskRef(id));
  return sortFindings(out);
}

// ---------------------------------------------------------------------------------------------------------------------
// Check 2 — the T11 carryover ledger (C19 link kinds)
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannerLedger {
  readonly carriedOut: Set<string>;
  /** `<parent>><child>:<KIND>` */
  readonly links: Set<string>;
  readonly carryoverLinks: number;
  readonly restDayLinks: number;
  readonly blocked: Set<string>;
  readonly blockedDateUnknown: number;
  readonly restDayResets: number;
  readonly anomalies: Record<PlannerLedgerAnomalyKind, number>;
}

type LedgerDay = Pick<PlannerBaselineProgramDay, "programDayId" | "dayDate" | "isRestDay">;
type LedgerTask = Pick<PlannerBaselineTask, "taskId" | "programDayId" | "status" | "carriedFromTaskId" | "carryCount">;

/**
 * T11: `carriedOut` = the `devredildi` tasks; a link per child; CARRYOVER when child count = parent count + 1, REST_DAY
 * when child count = 0 under a parent whose day is a rest day, else an anomaly; `blocked` = `bekliyor` tasks with count
 * >= 2 on a day before `asOf` (an unrepresentable day date is counted apart); `restDayResets` = REST_DAY links whose
 * parent count is > 0.
 */
export function plannerLedger(days: readonly LedgerDay[], tasks: readonly LedgerTask[], asOf: string): PlannerLedger {
  const dayById = new Map(days.map((d) => [d.programDayId, d]));
  const taskById = new Map(tasks.map((t) => [t.taskId, t]));
  const anomalies = Object.fromEntries(PLANNER_LEDGER_ANOMALY_KINDS.map((k) => [k, new Set<string>()])) as Record<PlannerLedgerAnomalyKind, Set<string>>;
  const carriedOut = new Set<string>();
  const links = new Set<string>();
  const blocked = new Set<string>();
  const blockedDateUnknown = new Set<string>();
  const parents = new Set<string>();
  let carryoverLinks = 0;
  let restDayLinks = 0;
  let restDayResets = 0;
  for (const t of taskById.values()) {
    const day = dayById.get(t.programDayId);
    if (!day) anomalies.TASK_DAY_MISSING.add(t.taskId);
    if (t.status === "devredildi") carriedOut.add(t.taskId);
    if (t.status === "bekliyor" && t.carryCount >= 2 && day) {
      if (day.dayDate === "UNREPRESENTABLE") blockedDateUnknown.add(t.taskId);
      else if (day.dayDate < asOf) blocked.add(t.taskId);
    }
    if (t.carriedFromTaskId === null) continue;
    const parent = taskById.get(t.carriedFromTaskId);
    if (!parent) {
      anomalies.LINK_PARENT_MISSING.add(t.taskId);
      continue;
    }
    parents.add(parent.taskId);
    const parentDay = dayById.get(parent.programDayId);
    if (t.carryCount === parent.carryCount + 1) {
      if (!links.has(`${parent.taskId}>${t.taskId}:CARRYOVER`)) carryoverLinks++;
      links.add(`${parent.taskId}>${t.taskId}:CARRYOVER`);
    } else if (t.carryCount === 0 && parentDay !== undefined && parentDay.isRestDay) {
      if (!links.has(`${parent.taskId}>${t.taskId}:REST_DAY`)) restDayLinks++;
      links.add(`${parent.taskId}>${t.taskId}:REST_DAY`);
      if (parent.carryCount > 0) restDayResets++;
    } else {
      anomalies.LINK_OF_NEITHER_KIND.add(t.taskId);
    }
  }
  for (const id of carriedOut) if (!parents.has(id)) anomalies.CARRIED_OUT_WITHOUT_CHILD.add(id);
  for (const id of parents) if (!carriedOut.has(id)) anomalies.PARENT_NOT_CARRIED_OUT.add(id);
  return {
    carriedOut,
    links,
    carryoverLinks,
    restDayLinks,
    blocked,
    blockedDateUnknown: blockedDateUnknown.size,
    restDayResets,
    anomalies: Object.fromEntries(PLANNER_LEDGER_ANOMALY_KINDS.map((k) => [k, anomalies[k].size])) as Record<PlannerLedgerAnomalyKind, number>,
  };
}

function ledgerDiff(legacy: Set<string>, spring: Set<string>, code: string, prefix: string, out: PlannerParityFinding[]): void {
  for (const id of legacy) if (!spring.has(id)) out.push({ check: "LEDGER", code: `${code}_MISSING_IN_SPRING`, ref: prefix + id });
  for (const id of spring) if (!legacy.has(id)) out.push({ check: "LEDGER", code: `${code}_EXTRA_IN_SPRING`, ref: prefix + id });
}

export function ledgerCheck(learner: PlannerBaselineLearner, spring: PlannerSpringSide, asOf: string): { findings: PlannerParityFinding[]; info: PlannerLedgerInfo } {
  const legacy = plannerLedger(learner.days, learner.tasks, asOf);
  const mirror = plannerLedger(spring.mirrorDays, spring.mirrorTasks, asOf);
  const out: PlannerParityFinding[] = [];
  ledgerDiff(legacy.carriedOut, mirror.carriedOut, "LEDGER_CARRIED_OUT", "task:", out);
  ledgerDiff(legacy.blocked, mirror.blocked, "LEDGER_BLOCKED", "task:", out);
  ledgerDiff(legacy.links, mirror.links, "LEDGER_LINK", "link:", out);
  return {
    findings: sortFindings(out),
    info: {
      carriedOut: legacy.carriedOut.size,
      carryoverLinks: legacy.carryoverLinks,
      restDayLinks: legacy.restDayLinks,
      blocked: legacy.blocked.size,
      blockedDateUnknown: legacy.blockedDateUnknown,
      restDayResets: legacy.restDayResets,
      legacyAnomalies: legacy.anomalies,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Check 3 — sealed history (T7 seal point)
// ---------------------------------------------------------------------------------------------------------------------

/** `task_set_sha256`: sha256 of the canonical JSON array of the sorted task row digests. */
export function plannerTaskSetSha256(rowSha256s: readonly string[]): string {
  return plannerCanonicalSha256([...rowSha256s].sort(cmp));
}

export function sealedHistoryCheck(learner: PlannerBaselineLearner, spring: PlannerSpringSide): { findings: PlannerParityFinding[]; info: PlannerSealedInfo } {
  const out: PlannerParityFinding[] = [];
  const add = (code: string, id: string) => out.push({ check: "SEALED_HISTORY", code, ref: dayRef(id) });
  const records = new Map(spring.sealedRecords.map((r) => [r.legacyDayId, r]));
  const shasByDay = new Map<string, string[]>();
  for (const t of learner.tasks) shasByDay.set(t.programDayId, [...(shasByDay.get(t.programDayId) ?? []), t.rowSha256]);
  const sealedDays = new Set<string>();
  let postSealChanges = 0;
  let daysWithPostSealChanges = 0;
  for (const d of learner.days) {
    if (d.closedAt === null) continue;
    sealedDays.add(d.programDayId);
    const changes = spring.postSealCounts[d.programDayId] ?? 0;
    postSealChanges += changes;
    if (changes > 0) daysWithPostSealChanges++;
    const r = records.get(d.programDayId);
    if (!r) {
      add("SEALED_RECORD_MISSING", d.programDayId);
      continue;
    }
    if (r.closedAtToken !== d.closedAt) add("SEALED_CLOSED_AT_MISMATCH", d.programDayId);
    if (changes === 0) {
      const shas = shasByDay.get(d.programDayId) ?? [];
      if (r.taskCount !== shas.length || r.taskSetSha256 !== plannerTaskSetSha256(shas)) add("SEALED_TASK_SET_MISMATCH", d.programDayId);
    }
  }
  for (const r of spring.sealedRecords) if (!sealedDays.has(r.legacyDayId)) add("SEALED_RECORD_FOR_UNSEALED_DAY", r.legacyDayId);
  return {
    findings: sortFindings(out),
    info: { legacySealedDays: sealedDays.size, records: spring.sealedRecords.length, postSealChanges, daysWithPostSealChanges },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The position gate and the projection
// ---------------------------------------------------------------------------------------------------------------------

function learnerProjection(learner: PlannerBaselineLearner, spring: PlannerSpringSide, asOf: string): PlannerLearnerProjection {
  const u = learner.userId;
  const page = learner.plannerFactStreamPosition;
  const gate: PlannerParityFinding[] = [];
  if (spring.incidents > 0) gate.push({ check: "SHADOW", code: "SHADOW_INCIDENT_RECORDED", ref: userRef(u) });
  const base = { userId: u, pagePosition: page, ledger: null, sealed: null };
  const notCompared = (reason: string, applied: number | null): PlannerLearnerProjection =>
    ({ ...base, status: "NOT_COMPARED", notComparedReason: reason, appliedPosition: applied, findings: [] });
  const drift = (applied: number | null): PlannerLearnerProjection =>
    ({ ...base, status: "DRIFT", notComparedReason: null, appliedPosition: applied, findings: sortFindings(gate) });

  let applied: number;
  if (spring.cursor !== null) {
    applied = spring.cursor.appliedSequence;
    if (spring.cursor.status === "HALTED") gate.push({ check: "SHADOW", code: "SHADOW_HALTED", ref: userRef(u) });
  } else {
    const cp = spring.checkpoint;
    if (cp?.status === "REJECTED") return gate.length ? drift(null) : notCompared(cp.rejectionReason ?? "NOT_BACKFILLED", null);
    if (cp?.status === "IN_PROGRESS") return gate.length ? drift(null) : notCompared("BACKFILL_IN_PROGRESS", null);
    if (cp?.status !== "COMPLETED") return gate.length ? drift(null) : notCompared("NOT_BACKFILLED", null);
    applied = cp.plannerFactStream;
  }
  if (applied > page) {
    gate.push({ check: "POSITION", code: "SPRING_AHEAD_OF_SOURCE", ref: userRef(u) });
    return drift(applied);
  }
  if (applied < page) return gate.length ? drift(applied) : notCompared("LAGGING", applied);

  const ledger = ledgerCheck(learner, spring, asOf);
  const sealed = sealedHistoryCheck(learner, spring);
  const findings = sortFindings([...gate, ...activeStateFindings(learner, spring), ...ledger.findings, ...sealed.findings]);
  return {
    userId: u,
    status: findings.length ? "DRIFT" : "CLEAN",
    notComparedReason: null,
    appliedPosition: applied,
    pagePosition: page,
    findings,
    ledger: ledger.info,
    sealed: sealed.info,
  };
}

/** Recomputes checks 1-3 and their verdict for every learner, in ascending user-id (page) order. */
export function expectedPlannerState(input: PlannerReconciliationInput): PlannerReconciliationProjection {
  const learners = [...input.learners]
    .sort((a, b) => cmp(a.baseline.userId, b.baseline.userId))
    .map((l) => learnerProjection(l.baseline, l.spring, input.asOf));
  const compared = learners.filter((l) => l.status !== "NOT_COMPARED").length;
  const verdict: PlannerParityVerdict =
    compared === 0
      ? "NO_COMPARABLE_LEARNERS"
      : learners.some((l) => l.status === "DRIFT")
        ? "DRIFT"
        : learners.some((l) => l.notComparedReason === "LAGGING")
          ? "NOT_COMPARED"
          : "CLEAN";
  return { asOf: input.asOf, verdict, learners };
}
