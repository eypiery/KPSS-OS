/**
 * @fileoverview W9-R — Pure TypeScript independent recomputation of the Assessment §M33 reconciliation
 * (`AssessmentParityReport.independentProjection()`). Combines historical T7 hash/count checks, trend projection
 * checks (`TrendRuleV1` + tie ambiguity), and user accounting (`comparedUsers + skippedIneligibleUsers = sourceUsers`).
 *
 * Pure: no SQL text, no database client, no environment read, no I/O, no clock.
 */

import type { HistoricalBaselineUserV1 } from "@kpss/contracts";
import {
  checkHistoricalUser,
  cmpUtf16,
  sortAssessmentFindings,
  typeCountsOfExams,
  type AssessmentParityFinding,
  type StoredHistoricalResultInput,
} from "./expected-historical-results";
import {
  checkTrendUser,
  evaluateTrendRuleV1,
  expectedTrendInputsForBaselineUser,
  type SubjectTrendOutput,
  type TrendCandidateInput,
} from "./expected-trend-inputs";

export type AssessmentLearnerStatus = "CLEAN" | "DRIFT" | "AMBIGUOUS" | "SKIPPED_INELIGIBLE" | "NOT_BACKFILLED";
export type AssessmentParityVerdict = "CLEAN" | "DRIFT" | "AMBIGUOUS" | "NO_COMPARABLE_LEARNERS";

export interface AssessmentReconciliationInput {
  readonly historical: boolean;
  readonly trend: boolean;
  readonly checkpoint: { readonly skippedIneligible: number } | null;
  readonly baselineUsers: readonly HistoricalBaselineUserV1[];
  readonly springUsers: ReadonlyArray<{
    readonly userId: string;
    readonly watermark: number | null;
    readonly results: readonly StoredHistoricalResultInput[];
  }>;
  readonly attribution?: {
    readonly examVersionId: string;
    readonly preparationIdsByUser: Readonly<Record<string, string>>;
  };
}

export interface AssessmentLearnerProjection {
  readonly userId: string;
  readonly status: AssessmentLearnerStatus;
  readonly legacyWatermark: number;
  readonly storedWatermark: number | null;
  readonly legacyExamCount: number;
  readonly springExamCount: number;
  readonly legacyTypeCounts: Record<string, number>;
  readonly springTypeCounts: Record<string, number>;
  readonly recordHashesMatched: number;
  readonly trendSubjects: readonly SubjectTrendOutput[];
  readonly ambiguousSubjectIds: readonly string[];
  readonly findings: AssessmentParityFinding[];
}

export interface AssessmentReconciliationProjection {
  readonly verdict: AssessmentParityVerdict;
  readonly sourceUsers: number;
  readonly comparedUsers: number;
  readonly skippedIneligibleUsers: number;
  readonly skippedExams: number;
  readonly unaccountedUsers: number;
  readonly globalFindings: AssessmentParityFinding[];
  readonly learners: AssessmentLearnerProjection[];
}

/** Independently recomputes the Assessment parity projection matching Java `AssessmentParityReport.independentProjection()`. */
export function expectedAssessmentState(input: AssessmentReconciliationInput): AssessmentReconciliationProjection {
  const baselineUsers = [...input.baselineUsers].sort((a, b) => cmpUtf16(a.userId, b.userId));
  const springByUser = new Map(input.springUsers.map((u) => [u.userId.toLowerCase(), u]));
  const importedWatermarks = new Map<string, number>();
  const resultUsers = new Set<string>();
  for (const s of input.springUsers) {
    const uid = s.userId.toLowerCase();
    if (s.watermark !== null) importedWatermarks.set(uid, s.watermark);
    if (s.results.length > 0) resultUsers.add(uid);
  }

  const globalFindings: AssessmentParityFinding[] = [];
  const learners: AssessmentLearnerProjection[] = [];
  const sourceUsers = baselineUsers.length;
  let comparedUsers = 0;
  let skippedIneligibleUsers = 0;
  let skippedExams = 0;
  let unaccountedUsers = 0;

  const backfillStarted = input.checkpoint !== null || importedWatermarks.size > 0 || resultUsers.size > 0;

  if (!backfillStarted) {
    for (const u of baselineUsers) {
      learners.push({
        userId: u.userId.toLowerCase(),
        status: "NOT_BACKFILLED",
        legacyWatermark: u.watermark,
        storedWatermark: null,
        legacyExamCount: u.exams.length,
        springExamCount: 0,
        legacyTypeCounts: typeCountsOfExams(u.exams),
        springTypeCounts: {},
        recordHashesMatched: 0,
        trendSubjects: [],
        ambiguousSubjectIds: [],
        findings: [],
      });
    }
  } else {
    const sourceIds = new Set(baselineUsers.map((u) => u.userId.toLowerCase()));
    for (const uid of resultUsers) {
      if (!importedWatermarks.has(uid)) {
        globalFindings.push({ check: "ACCOUNTING", code: "MISSING_USER_WATERMARK", ref: `user:${uid}` });
      }
    }
    for (const uid of importedWatermarks.keys()) {
      if (!sourceIds.has(uid)) {
        globalFindings.push({ check: "ACCOUNTING", code: "EXTRA_SPRING_USER", ref: `user:${uid}` });
      }
    }

    const notImported: HistoricalBaselineUserV1[] = [];
    for (const u of baselineUsers) {
      const uid = u.userId.toLowerCase();
      if (importedWatermarks.has(uid)) {
        comparedUsers++;
        const springSide = springByUser.get(uid);
        const springResults = springSide?.results ?? [];
        const storedWatermark = importedWatermarks.get(uid) ?? null;

        let findings: AssessmentParityFinding[] = [];
        let springExamCount = 0;
        let springTypeCounts: Record<string, number> = {};
        let recordHashesMatched = 0;
        const legacyTypeCounts = typeCountsOfExams(u.exams);

        if (input.historical) {
          const prepId = input.attribution?.preparationIdsByUser[uid];
          const hist = checkHistoricalUser(
            u,
            storedWatermark,
            springResults,
            input.attribution && prepId ? { examVersionId: input.attribution.examVersionId, preparationId: prepId } : undefined,
          );
          findings = [...findings, ...hist.findings];
          springExamCount = hist.springExamCount;
          springTypeCounts = hist.springTypeCounts;
          recordHashesMatched = hist.recordHashesMatched;
        }

        let trendSubjects: readonly SubjectTrendOutput[] = [];
        let ambiguousSubjectIds: readonly string[] = [];
        if (input.trend) {
          const springCandidates: TrendCandidateInput[] = springResults.flatMap((r) =>
            r.exam.subjects.map((s) => ({
              examId: r.exam.id,
              type: r.exam.type,
              date: r.exam.date,
              createdAt: r.exam.createdAt,
              subjectId: s.subjectId,
              net: s.net,
            })),
          );
          const springTrend = evaluateTrendRuleV1(springCandidates);
          const expectedTrend = expectedTrendInputsForBaselineUser(u);
          const trendCheck = checkTrendUser(uid, expectedTrend, springTrend);
          findings = [...findings, ...trendCheck.findings];
          trendSubjects = trendCheck.trendSubjects;
          ambiguousSubjectIds = trendCheck.ambiguousSubjectIds;
        }

        const sortedFindings = sortAssessmentFindings(findings);
        const status: AssessmentLearnerStatus =
          sortedFindings.length > 0 ? "DRIFT" : ambiguousSubjectIds.length > 0 ? "AMBIGUOUS" : "CLEAN";

        learners.push({
          userId: uid,
          status,
          legacyWatermark: u.watermark,
          storedWatermark,
          legacyExamCount: u.exams.length,
          springExamCount,
          legacyTypeCounts,
          springTypeCounts,
          recordHashesMatched,
          trendSubjects,
          ambiguousSubjectIds,
          findings: sortedFindings,
        });
      } else {
        notImported.push(u);
      }
    }

    if (input.checkpoint !== null) {
      skippedIneligibleUsers = input.checkpoint.skippedIneligible;
      if (skippedIneligibleUsers === notImported.length) {
        for (const u of notImported) {
          skippedExams += u.exams.length;
          learners.push(nonComparedLearner(u, "SKIPPED_INELIGIBLE"));
        }
      } else {
        unaccountedUsers = Math.abs(sourceUsers - comparedUsers - skippedIneligibleUsers);
        globalFindings.push({
          check: "ACCOUNTING",
          code: "UNACCOUNTED_USERS",
          ref: `source=${sourceUsers},compared=${comparedUsers},skipped=${skippedIneligibleUsers}`,
        });
        for (const u of notImported) {
          learners.push(nonComparedLearner(u, "NOT_BACKFILLED"));
        }
      }
    } else {
      unaccountedUsers = notImported.length;
      if (unaccountedUsers > 0) {
        globalFindings.push({
          check: "ACCOUNTING",
          code: "UNACCOUNTED_USERS",
          ref: `source=${sourceUsers},compared=${comparedUsers},checkpoint=absent`,
        });
      }
      for (const u of notImported) {
        learners.push(nonComparedLearner(u, "NOT_BACKFILLED"));
      }
    }

    learners.sort((a, b) => cmpUtf16(a.userId, b.userId));
  }

  const sortedGlobal = sortAssessmentFindings(globalFindings);
  const anyDrift = sortedGlobal.length > 0 || learners.some((l) => l.status === "DRIFT");
  const anyAmbiguous = learners.some((l) => l.status === "AMBIGUOUS");
  const verdict: AssessmentParityVerdict = anyDrift
    ? "DRIFT"
    : comparedUsers === 0
      ? "NO_COMPARABLE_LEARNERS"
      : anyAmbiguous
        ? "AMBIGUOUS"
        : "CLEAN";

  return {
    verdict,
    sourceUsers,
    comparedUsers,
    skippedIneligibleUsers,
    skippedExams,
    unaccountedUsers,
    globalFindings: sortedGlobal,
    learners,
  };
}

function nonComparedLearner(u: HistoricalBaselineUserV1, status: "SKIPPED_INELIGIBLE" | "NOT_BACKFILLED"): AssessmentLearnerProjection {
  return {
    userId: u.userId.toLowerCase(),
    status,
    legacyWatermark: u.watermark,
    storedWatermark: null,
    legacyExamCount: u.exams.length,
    springExamCount: 0,
    legacyTypeCounts: typeCountsOfExams(u.exams),
    springTypeCounts: {},
    recordHashesMatched: 0,
    trendSubjects: [],
    ambiguousSubjectIds: [],
    findings: [],
  };
}
