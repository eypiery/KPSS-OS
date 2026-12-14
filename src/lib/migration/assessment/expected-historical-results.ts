/**
 * @fileoverview W9-R — Pure TypeScript recomputation of historical result T7 hashes and per-user historical parity
 * checks (WAVE9_EXECUTION_BRIEF §2 T7, §4 W9-R).
 *
 * Pure: no SQL text, no database client, no environment read, no I/O, no clock.
 */

import {
  assessmentHistoricalNetString,
  assessmentHistoricalRecordCanonicalJson,
  computeAssessmentHistoricalRecordHash,
  type HistoricalBaselineExamV1,
  type HistoricalBaselineUserV1,
} from "@kpss/contracts";

export const ASSESSMENT_PARITY_CHECKS = [
  "ACCOUNTING",
  "HISTORICAL_WATERMARK",
  "HISTORICAL_PROVENANCE",
  "HISTORICAL_COUNT",
  "HISTORICAL_HASH",
  "TREND",
  "GRADING",
] as const;

export type AssessmentParityCheck = (typeof ASSESSMENT_PARITY_CHECKS)[number];

export interface AssessmentParityFinding {
  readonly check: AssessmentParityCheck;
  readonly code: string;
  readonly ref: string;
}

export interface StoredHistoricalResultInput {
  readonly exam: HistoricalBaselineExamV1;
  readonly preparationId: string;
  readonly examVersionId: string;
  readonly attemptId: string | null;
  readonly sourceWatermark: number;
  readonly migratedAt: string | null;
}

/** UTF-16 code-unit order matching Java `String.compareTo`. */
export function cmpUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortAssessmentFindings(findings: readonly AssessmentParityFinding[]): AssessmentParityFinding[] {
  const dedup = new Map<string, AssessmentParityFinding>();
  for (const f of findings) dedup.set(`${f.check}\u0000${f.code}\u0000${f.ref}`, f);
  return [...dedup.values()].sort(
    (x, y) =>
      ASSESSMENT_PARITY_CHECKS.indexOf(x.check) - ASSESSMENT_PARITY_CHECKS.indexOf(y.check) ||
      cmpUtf16(x.code, y.code) ||
      cmpUtf16(x.ref, y.ref),
  );
}

/** T7 canonical JSON and SHA-256 hash of one historical result. */
export function expectedHistoricalResultHash(exam: HistoricalBaselineExamV1): { readonly canonical: string; readonly sha256: string } {
  return {
    canonical: assessmentHistoricalRecordCanonicalJson(exam),
    sha256: computeAssessmentHistoricalRecordHash(exam),
  };
}

export function typeCountsOfExams(exams: readonly HistoricalBaselineExamV1[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const sortedTypes = [...new Set(exams.map((e) => e.type))].sort(cmpUtf16);
  for (const t of sortedTypes) counts[t] = 0;
  for (const e of exams) counts[e.type] = (counts[e.type] ?? 0) + 1;
  return counts;
}

export interface HistoricalUserCheckResult {
  readonly findings: AssessmentParityFinding[];
  readonly legacyExamCount: number;
  readonly springExamCount: number;
  readonly legacyTypeCounts: Record<string, number>;
  readonly springTypeCounts: Record<string, number>;
  readonly recordHashesMatched: number;
}

/** Recomputes historical parity findings (watermark, provenance, counts, per-type counts, T7 hashes) for one user. */
export function checkHistoricalUser(
  baselineUser: HistoricalBaselineUserV1,
  storedWatermark: number | null,
  springResults: readonly StoredHistoricalResultInput[],
  expectedAttribution?: { readonly examVersionId: string; readonly preparationId: string },
): HistoricalUserCheckResult {
  const userId = baselineUser.userId;
  const findings: AssessmentParityFinding[] = [];

  if (storedWatermark === null || storedWatermark !== baselineUser.watermark) {
    findings.push({ check: "HISTORICAL_WATERMARK", code: "WATERMARK_MISMATCH", ref: `user:${userId}` });
  }

  const legacyTypes = typeCountsOfExams(baselineUser.exams);
  const springTypes = typeCountsOfExams(springResults.map((r) => r.exam));

  if (baselineUser.exams.length !== springResults.length) {
    findings.push({ check: "HISTORICAL_COUNT", code: "RESULT_COUNT_MISMATCH", ref: `user:${userId}` });
  }

  const allTypes = [...new Set([...Object.keys(legacyTypes), ...Object.keys(springTypes)])].sort(cmpUtf16);
  for (const type of allTypes) {
    if ((legacyTypes[type] ?? 0) !== (springTypes[type] ?? 0)) {
      findings.push({ check: "HISTORICAL_COUNT", code: "TYPE_COUNT_MISMATCH", ref: `user:${userId}:type:${type}` });
    }
  }

  const expectedHashes = new Map<string, string>();
  for (const exam of baselineUser.exams) {
    // Validates T7 net encoding & computes sha256(JCS(record))
    for (const s of exam.subjects) assessmentHistoricalNetString(s.net);
    expectedHashes.set(exam.id.toLowerCase(), computeAssessmentHistoricalRecordHash(exam));
  }

  const byId = new Map<string, StoredHistoricalResultInput>();
  for (const s of springResults) {
    const id = s.exam.id.toLowerCase();
    byId.set(id, s);
    if (s.attemptId !== null || s.migratedAt === null) {
      findings.push({ check: "HISTORICAL_PROVENANCE", code: "PROVENANCE_MISMATCH", ref: `exam:${id}` });
    }
    if (expectedAttribution) {
      if (
        s.examVersionId.toLowerCase() !== expectedAttribution.examVersionId.toLowerCase() ||
        s.preparationId.toLowerCase() !== expectedAttribution.preparationId.toLowerCase()
      ) {
        findings.push({ check: "HISTORICAL_PROVENANCE", code: "ATTRIBUTION_MISMATCH", ref: `exam:${id}` });
      }
    }
    if (storedWatermark !== null && s.sourceWatermark !== storedWatermark) {
      findings.push({ check: "HISTORICAL_WATERMARK", code: "RESULT_WATERMARK_MISMATCH", ref: `exam:${id}` });
    }
  }

  const allIds = [...new Set([...expectedHashes.keys(), ...byId.keys()])].sort(cmpUtf16);
  let recordHashesMatched = 0;
  for (const id of allIds) {
    const expHash = expectedHashes.get(id);
    const actual = byId.get(id);
    if (expHash === undefined) {
      findings.push({ check: "HISTORICAL_HASH", code: "RECORD_EXTRA_IN_SPRING", ref: `exam:${id}` });
    } else if (actual === undefined) {
      findings.push({ check: "HISTORICAL_HASH", code: "RECORD_MISSING_IN_SPRING", ref: `exam:${id}` });
    } else {
      const actHash = computeAssessmentHistoricalRecordHash(actual.exam);
      if (expHash !== actHash) {
        findings.push({ check: "HISTORICAL_HASH", code: "RECORD_HASH_MISMATCH", ref: `exam:${id}` });
      } else {
        recordHashesMatched++;
      }
    }
  }

  return {
    findings: sortAssessmentFindings(findings),
    legacyExamCount: baselineUser.exams.length,
    springExamCount: springResults.length,
    legacyTypeCounts: legacyTypes,
    springTypeCounts: springTypes,
    recordHashesMatched,
  };
}
