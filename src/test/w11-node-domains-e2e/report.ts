/**
 * W11-X — the report contract of the Wave 11 local end-to-end (WAVE11_EXECUTION_BRIEF §4 W11-X "Exit: writes
 * `w11-e2e-report.json` (counts per journey) for W11-V"; §4 W11-V: the readiness gate fails on a missing W11-X journey
 * or any J-count mismatch).
 *
 * The file is `<W11_X_EVIDENCE_DIR>/w11-e2e-report.json`; without `W11_X_EVIDENCE_DIR` it goes to a fresh temporary
 * directory (never into the checkout, so the evidence run's porcelain check stays clean). W11-V imports this module
 * (schema id, journey ids, expected counts and {@link evaluateW11XReport}) instead of re-declaring the format.
 *
 * A journey is `PASS` only when its test body completed AND every count equals {@link W11X_EXPECTED_COUNTS}; a journey
 * whose body threw is `FAIL` (with the first line of the error); a journey that never started is `NOT_RUN` and is listed
 * in `notRunJourneys`. Nothing is synthesized: every count is read back from the services' own databases or from the
 * in-process adapters after the journey ran.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const W11X_REPORT_SCHEMA = "kpss.w11x-node-domains-e2e-report.v1" as const;
export const W11X_REPORT_FILE = "w11-e2e-report.json" as const;
export const W11X_JOURNEYS = ["J1", "J2", "J3", "J4", "J5"] as const;
export type W11XJourneyId = (typeof W11X_JOURNEYS)[number];

/** What each journey must count (§4 W11-X journeys). The e2e asserts exactly these; W11-V re-checks them. */
export const W11X_EXPECTED_COUNTS = {
  /** start → answer all → `/finish` ×2 + internal finalize replay → 1 result, 1 backbone `game.session.completed`. */
  J1: {
    userFinishCalls: 2,
    internalFinalizeReplays: 1,
    finalizations: 1,
    results: 1,
    outboxRows: 1,
    /** `game_finalize_duplicates_total{outcome="replay"}` delta: the second `/finish` + the internal replay. */
    duplicateReplays: 2,
    duplicateConflicts: 0,
    backboneEvents: 1,
  },
  /** comment with `mock-email` down → commit → outbox → backbone → 1 record → retries → DLQ after 5; `mock-push` sent. */
  J2: {
    comments: 1,
    outboxRows: 1,
    backboneEvents: 1,
    records: 1,
    deliveries: 2,
    pushSent: 1,
    emailAttempts: 5,
    emailDead: 1,
    deadLetters: 1,
  },
  /** backbone down → the comment still commits; after recovery exactly 1 record. */
  J3: {
    comments: 1,
    unpublishedWhileDown: 1,
    backboneEventsWhileDown: 0,
    recordsWhileDown: 0,
    backboneEvents: 1,
    records: 1,
  },
  /** export → import round-trips the markers through `settings_refresh_schedule`; the internal refresh routes see them. */
  J4: {
    scheduleRows: 1,
    markersRoundTripped: 1,
    internalMarkersMatch: 1,
    legacyMarkerColumnsWritten: 0,
  },
  /** a moderator hides a post → absent from the feed. */
  J5: {
    reports: 1,
    feedHitsBefore: 1,
    hiddenPosts: 1,
    moderationActions: 1,
    feedHitsAfter: 0,
  },
} as const satisfies Record<W11XJourneyId, Record<string, number>>;

export type W11XJourneyStatus = "PASS" | "FAIL" | "NOT_RUN";

export interface W11XJourneyReport {
  status: W11XJourneyStatus;
  counts: Record<string, number>;
  /** First line of the error when `status` is `FAIL`. */
  failure?: string;
}

export interface W11XReport {
  schema: typeof W11X_REPORT_SCHEMA;
  generatedAt: string;
  /** `server_version` of the live PostgreSQL the run used (empty when it never connected). */
  postgresServerVersion: string;
  journeys: Record<W11XJourneyId, W11XJourneyReport>;
  notRunJourneys: W11XJourneyId[];
}

/** Every reason the report is not a clean five-journey PASS (empty = clean). Used by the e2e and by W11-V. */
export function evaluateW11XReport(report: unknown): string[] {
  const problems: string[] = [];
  if (typeof report !== "object" || report === null) return ["report is not an object"];
  const r = report as Partial<W11XReport>;
  if (r.schema !== W11X_REPORT_SCHEMA) problems.push(`schema is ${String(r.schema)}, expected ${W11X_REPORT_SCHEMA}`);
  for (const id of W11X_JOURNEYS) {
    const j = r.journeys?.[id];
    if (!j) {
      problems.push(`${id}: missing`);
      continue;
    }
    if (j.status !== "PASS") problems.push(`${id}: status ${String(j.status)}${j.failure ? ` (${j.failure})` : ""}`);
    const expected = W11X_EXPECTED_COUNTS[id] as Record<string, number>;
    for (const [key, value] of Object.entries(expected)) {
      if (j.counts?.[key] !== value) problems.push(`${id}: ${key} = ${String(j.counts?.[key])}, expected ${value}`);
    }
  }
  return problems;
}

/** Mutable collector: the e2e records counts as each journey runs and writes the report once in `afterAll`. */
export class W11XReportCollector {
  private readonly journeys = new Map<W11XJourneyId, W11XJourneyReport>();
  postgresServerVersion = "";

  count(id: W11XJourneyId, key: string, value: number): void {
    const j = this.ensure(id);
    j.counts[key] = value;
  }

  pass(id: W11XJourneyId): void {
    this.ensure(id).status = "PASS";
  }

  fail(id: W11XJourneyId, err: unknown): void {
    const j = this.ensure(id);
    j.status = "FAIL";
    const text = err instanceof Error ? err.message : String(err);
    j.failure = text.split("\n")[0]!.slice(0, 500);
  }

  counts(id: W11XJourneyId): Record<string, number> {
    return { ...(this.journeys.get(id)?.counts ?? {}) };
  }

  build(now: Date = new Date()): W11XReport {
    const journeys = {} as Record<W11XJourneyId, W11XJourneyReport>;
    for (const id of W11X_JOURNEYS) {
      const j = this.journeys.get(id);
      journeys[id] = j ? { ...j, counts: { ...j.counts } } : { status: "NOT_RUN", counts: {} };
    }
    return {
      schema: W11X_REPORT_SCHEMA,
      generatedAt: now.toISOString(),
      postgresServerVersion: this.postgresServerVersion,
      journeys,
      notRunJourneys: W11X_JOURNEYS.filter((id) => journeys[id].status === "NOT_RUN"),
    };
  }

  private ensure(id: W11XJourneyId): W11XJourneyReport {
    let j = this.journeys.get(id);
    if (!j) {
      j = { status: "NOT_RUN", counts: {} };
      this.journeys.set(id, j);
    }
    return j;
  }
}

/** `W11_X_EVIDENCE_DIR` (resolved) or a fresh temporary directory outside the checkout. */
export function resolveW11XEvidenceDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.W11_X_EVIDENCE_DIR ? path.resolve(env.W11_X_EVIDENCE_DIR) : fs.mkdtempSync(path.join(os.tmpdir(), "w11x-evidence-"));
}

/** Writes `<dir>/w11-e2e-report.json` and returns its path. */
export function writeW11XReport(dir: string, report: W11XReport): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, W11X_REPORT_FILE);
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return file;
}
