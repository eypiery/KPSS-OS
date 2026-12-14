/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §2 T11, §1 C19) — the PURE half of the local carryover-ledger census:
 * per learner, the T11 ledger with exactly the semantics of W8-D's `CarryLedger` (platform-planner
 * `domain/ledger/CarryLedger.java`), aggregated into counts.
 *
 *  - `carriedOut` = `devredildi` tasks;
 *  - a link (`carried_from_task_id` → id) is `CARRYOVER` when the child `carry_count` = parent `carry_count` + 1, else
 *    `REST_DAY` when the child `carry_count` = 0 and the parent's day has `is_rest_day = true` (no writer ever resets
 *    that flag), else an anomaly (`LINK_OF_NEITHER_KIND`);
 *  - `blocked` = past-day (day date before the explicit `asOf`) `bekliyor` tasks with `carry_count >= 2`;
 *  - `restDayResets` = `REST_DAY` links whose parent count is > 0 (the C19 bypass) — informational, NEVER an anomaly;
 *  - anomalies (each counted, never drift): `CARRIED_OUT_WITHOUT_CHILD`, `LINK_OF_NEITHER_KIND`, `LINK_PARENT_MISSING`,
 *    `PARENT_NOT_CARRIED_OUT`, `TASK_DAY_MISSING`.
 *
 * No SQL text and no database client live here: the read is `scripts/planner/lib/carry-ledger-census-sql.ts`. The
 * report carries counts only — no learner, day or task identifier and no row value.
 */

export const CENSUS_STATUS_DEVREDILDI = "devredildi";
export const CENSUS_STATUS_BEKLIYOR = "bekliyor";
export const CENSUS_BLOCK_COUNT = 2;

export const LEDGER_ANOMALY_KINDS = [
  "CARRIED_OUT_WITHOUT_CHILD",
  "LINK_OF_NEITHER_KIND",
  "LINK_PARENT_MISSING",
  "PARENT_NOT_CARRIED_OUT",
  "TASK_DAY_MISSING",
] as const;
export type LedgerAnomalyKind = (typeof LEDGER_ANOMALY_KINDS)[number];

export type LedgerLinkKind = "CARRYOVER" | "REST_DAY";

/** One legacy day as the census sees it; `date` is the raw `date::text` token. */
export interface CensusDay {
  readonly id: string;
  readonly isRestDay: boolean;
  readonly date: string | null;
}

/** One legacy task as the census sees it. */
export interface CensusTask {
  readonly id: string;
  readonly dayId: string;
  readonly status: string;
  readonly carriedFromTaskId: string | null;
  readonly carryCount: number;
}

/** One learner's ledger, as counts plus the classified links (ids stay in memory; the report prints counts only). */
export interface LearnerLedger {
  readonly carriedOut: number;
  readonly links: ReadonlyArray<{ readonly parentId: string; readonly childId: string; readonly kind: LedgerLinkKind }>;
  readonly blocked: number | null;
  readonly blockedDateUnknown: number | null;
  readonly restDayResets: number;
  readonly anomalies: Readonly<Record<LedgerAnomalyKind, number>>;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A representable calendar date token (`YYYY-MM-DD`), else null (BC, five-digit year, `infinity`: T22 UNREPRESENTABLE). */
export function representableDate(token: string | null): string | null {
  return token !== null && ISO_DATE.test(token) ? token : null;
}

function zeroAnomalies(): Record<LedgerAnomalyKind, number> {
  return Object.fromEntries(LEDGER_ANOMALY_KINDS.map((k) => [k, 0])) as Record<LedgerAnomalyKind, number>;
}

/**
 * One learner's T11 ledger (the `CarryLedger.compute` rules). `asOf` is the explicit "today" for `blocked` (no wall
 * clock); `null` leaves `blocked` uncomputed.
 */
export function computeLearnerLedger(days: readonly CensusDay[], learnerTasks: readonly CensusTask[], asOf: string | null): LearnerLedger {
  if (asOf !== null && !ISO_DATE.test(asOf)) throw new Error("asOf must be YYYY-MM-DD");
  const dayById = new Map<string, CensusDay>();
  for (const d of days) {
    if (dayById.has(d.id)) throw new Error("duplicate day id");
    dayById.set(d.id, d);
  }
  const taskById = new Map<string, CensusTask>();
  for (const t of learnerTasks) {
    if (taskById.has(t.id)) throw new Error("duplicate task id");
    taskById.set(t.id, t);
  }

  const anomalies = zeroAnomalies();
  const links: Array<{ parentId: string; childId: string; kind: LedgerLinkKind }> = [];
  const carriedOutIds = new Set<string>();
  const parentsWithChild = new Set<string>();
  let blocked = 0;
  let blockedDateUnknown = 0;
  let restDayResets = 0;

  for (const t of taskById.values()) {
    const day = dayById.get(t.dayId);
    if (!day) anomalies.TASK_DAY_MISSING++;
    if (t.status === CENSUS_STATUS_DEVREDILDI) carriedOutIds.add(t.id);
    if (t.status === CENSUS_STATUS_BEKLIYOR && t.carryCount >= CENSUS_BLOCK_COUNT && day) {
      const date = representableDate(day.date);
      if (date === null) blockedDateUnknown++;
      else if (asOf !== null && date < asOf) blocked++;
    }
    if (t.carriedFromTaskId === null) continue;
    const parent = taskById.get(t.carriedFromTaskId);
    if (!parent) {
      anomalies.LINK_PARENT_MISSING++;
      continue;
    }
    parentsWithChild.add(parent.id);
    const parentDay = dayById.get(parent.dayId);
    if (t.carryCount === parent.carryCount + 1) {
      links.push({ parentId: parent.id, childId: t.id, kind: "CARRYOVER" });
    } else if (t.carryCount === 0 && parentDay !== undefined && parentDay.isRestDay) {
      links.push({ parentId: parent.id, childId: t.id, kind: "REST_DAY" });
      if (parent.carryCount > 0) restDayResets++;
    } else {
      anomalies.LINK_OF_NEITHER_KIND++;
    }
  }
  for (const id of carriedOutIds) if (!parentsWithChild.has(id)) anomalies.CARRIED_OUT_WITHOUT_CHILD++;
  for (const id of parentsWithChild) if (!carriedOutIds.has(id)) anomalies.PARENT_NOT_CARRIED_OUT++;

  links.sort((a, b) => (a.parentId + a.childId + a.kind < b.parentId + b.childId + b.kind ? -1 : 1));
  return {
    carriedOut: carriedOutIds.size,
    links,
    blocked: asOf === null ? null : blocked,
    blockedDateUnknown: asOf === null ? null : blockedDateUnknown,
    restDayResets,
    anomalies,
  };
}

export type CensusVerdict = "CLEAN" | "LEGACY_LEDGER_ANOMALY";

/** The census report: counts only. */
export interface CarryLedgerCensusReport {
  readonly learners: number;
  readonly learnersWithAnomaly: number;
  readonly days: number;
  readonly tasks: number;
  readonly carriedOut: number;
  readonly links: Readonly<Record<LedgerLinkKind, number>>;
  /** Informational (C19), never an anomaly. */
  readonly restDayResets: number;
  /** null when no `--as-of` was given. */
  readonly blocked: number | null;
  readonly blockedDateUnknown: number | null;
  readonly anomalies: Readonly<Record<LedgerAnomalyKind, number>>;
  readonly anomalyTotal: number;
  readonly verdict: CensusVerdict;
}

/** Accumulates learner ledgers into one report (order independent). */
export class CarryLedgerCensus {
  private learners = 0;
  private learnersWithAnomaly = 0;
  private days = 0;
  private taskCount = 0;
  private carriedOut = 0;
  private readonly links: Record<LedgerLinkKind, number> = { CARRYOVER: 0, REST_DAY: 0 };
  private restDayResets = 0;
  private blocked = 0;
  private blockedDateUnknown = 0;
  private readonly anomalies = zeroAnomalies();

  constructor(private readonly asOf: string | null) {
    if (asOf !== null && !ISO_DATE.test(asOf)) throw new Error("asOf must be YYYY-MM-DD");
  }

  addLearner(days: readonly CensusDay[], learnerTasks: readonly CensusTask[]): LearnerLedger {
    const ledger = computeLearnerLedger(days, learnerTasks, this.asOf);
    this.learners++;
    this.days += days.length;
    this.taskCount += learnerTasks.length;
    this.carriedOut += ledger.carriedOut;
    for (const l of ledger.links) this.links[l.kind]++;
    this.restDayResets += ledger.restDayResets;
    this.blocked += ledger.blocked ?? 0;
    this.blockedDateUnknown += ledger.blockedDateUnknown ?? 0;
    let any = 0;
    for (const k of LEDGER_ANOMALY_KINDS) {
      this.anomalies[k] += ledger.anomalies[k];
      any += ledger.anomalies[k];
    }
    if (any > 0) this.learnersWithAnomaly++;
    return ledger;
  }

  report(): CarryLedgerCensusReport {
    const anomalyTotal = LEDGER_ANOMALY_KINDS.reduce((n, k) => n + this.anomalies[k], 0);
    return {
      learners: this.learners,
      learnersWithAnomaly: this.learnersWithAnomaly,
      days: this.days,
      tasks: this.taskCount,
      carriedOut: this.carriedOut,
      links: { ...this.links },
      restDayResets: this.restDayResets,
      blocked: this.asOf === null ? null : this.blocked,
      blockedDateUnknown: this.asOf === null ? null : this.blockedDateUnknown,
      anomalies: { ...this.anomalies },
      anomalyTotal,
      verdict: anomalyTotal === 0 ? "CLEAN" : "LEGACY_LEDGER_ANOMALY",
    };
  }
}

/** `--strict` turns a census with any anomaly into a non-zero exit; `restDayResets` never does. */
export function censusExitCode(report: CarryLedgerCensusReport, strict: boolean): 0 | 1 {
  return strict && report.anomalyTotal > 0 ? 1 : 0;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Serializes a census report; refuses (throws) if any UUID-shaped value would be printed. */
export function formatCensusReport(report: Record<string, unknown>): string {
  const text = JSON.stringify(report, null, 2);
  if (UUID_RE.test(text)) throw new Error("census report refused: it would print an identifier");
  return text;
}
