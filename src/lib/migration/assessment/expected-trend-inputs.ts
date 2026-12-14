/**
 * @fileoverview W9-R — Pure TypeScript recomputation of `TrendRuleV1` (legacy `getCronTrendInputs` semantics + C9 tie
 * detection → `AMBIGUOUS`) and trend parity comparison (WAVE9_EXECUTION_BRIEF §1 C9, §4 W9-R).
 *
 * Pure: no SQL text, no database client, no environment read, no I/O, no clock.
 */

import { assessmentHistoricalNetString, type HistoricalBaselineUserV1 } from "@kpss/contracts";
import { cmpUtf16, sortAssessmentFindings, type AssessmentParityFinding } from "./expected-historical-results";

export const TREND_GENEL_DENEME = "genel_deneme" as const;
const TREND_WINDOW = 3;

export interface TrendCandidateInput {
  readonly examId: string;
  readonly type: string;
  readonly date: string;
  readonly createdAt: string;
  readonly subjectId: string;
  readonly net: number;
}

export interface SubjectTrendOutput {
  readonly subjectId: string;
  readonly lastThreeNetsChronological: readonly [string, string, string];
  readonly latestExamId: string;
}

export interface TrendEvaluationOutput {
  readonly subjects: readonly SubjectTrendOutput[];
  readonly ambiguousSubjectIds: readonly string[];
}

/**
 * Evaluates W9-D's `TrendRuleV1` (`getCronTrendInputs` semantics):
 * - filters `type === "genel_deneme"`;
 * - groups by `subjectId` in ordinal UTF-16 order;
 * - orders by `date DESC, createdAt DESC` (T7 ISO-8601 UTC strings compare identically to instants);
 * - any `(date, createdAt)` tie touching ranks 1..3 marks the subject `AMBIGUOUS` (never emitted as determined);
 * - fewer than 3 rows emits nothing; >= 3 rows emits oldest-first `[3rd, 2nd, 1st]` nets + `latestExamId`.
 */
export function evaluateTrendRuleV1(candidates: readonly TrendCandidateInput[]): TrendEvaluationOutput {
  const bySubject = new Map<string, TrendCandidateInput[]>();
  const seenPairs = new Set<string>();
  for (const c of candidates) {
    const key = `${c.examId.toLowerCase()}/${c.subjectId}`;
    if (seenPairs.has(key)) {
      throw new Error("an (exam, subject) pair appears twice");
    }
    seenPairs.add(key);
    if (c.type === TREND_GENEL_DENEME) {
      const list = bySubject.get(c.subjectId) ?? [];
      list.push(c);
      bySubject.set(c.subjectId, list);
    }
  }

  const subjects: SubjectTrendOutput[] = [];
  const ambiguousSubjectIds: string[] = [];
  const sortedSubjectIds = [...bySubject.keys()].sort(cmpUtf16);

  for (const subjectId of sortedSubjectIds) {
    const rows = [...bySubject.get(subjectId)!];
    if (rows.length < TREND_WINDOW) continue;
    rows.sort((a, b) => cmpUtf16(b.date, a.date) || cmpUtf16(b.createdAt, a.createdAt));

    let tie = false;
    const lastPair = Math.min(TREND_WINDOW, rows.length - 1);
    for (let i = 0; i < lastPair; i++) {
      if (rows[i]!.date === rows[i + 1]!.date && rows[i]!.createdAt === rows[i + 1]!.createdAt) {
        tie = true;
        break;
      }
    }
    if (tie) {
      ambiguousSubjectIds.push(subjectId);
      continue;
    }

    subjects.push({
      subjectId,
      lastThreeNetsChronological: [
        assessmentHistoricalNetString(rows[2]!.net),
        assessmentHistoricalNetString(rows[1]!.net),
        assessmentHistoricalNetString(rows[0]!.net),
      ],
      latestExamId: rows[0]!.examId.toLowerCase(),
    });
  }

  return { subjects, ambiguousSubjectIds };
}

/** Derives `TrendCandidateInput[]` from a baseline user's exams and evaluates `TrendRuleV1`. */
export function expectedTrendInputsForBaselineUser(user: HistoricalBaselineUserV1): TrendEvaluationOutput {
  const candidates: TrendCandidateInput[] = [];
  for (const exam of user.exams) {
    for (const s of exam.subjects) {
      candidates.push({
        examId: exam.id,
        type: exam.type,
        date: exam.date,
        createdAt: exam.createdAt,
        subjectId: s.subjectId,
        net: s.net,
      });
    }
  }
  return evaluateTrendRuleV1(candidates);
}

/** Compares baseline-derived trend evaluation against Spring's stored-result trend evaluation. */
export function checkTrendUser(
  userId: string,
  expected: TrendEvaluationOutput,
  spring: TrendEvaluationOutput,
): {
  readonly findings: AssessmentParityFinding[];
  readonly trendSubjects: readonly SubjectTrendOutput[];
  readonly ambiguousSubjectIds: readonly string[];
} {
  const findings: AssessmentParityFinding[] = [];
  const ambiguous = [...new Set([...spring.ambiguousSubjectIds, ...expected.ambiguousSubjectIds])].sort(cmpUtf16);

  const expAmb = [...expected.ambiguousSubjectIds].sort(cmpUtf16);
  const sprAmb = [...spring.ambiguousSubjectIds].sort(cmpUtf16);
  if (expAmb.length !== sprAmb.length || expAmb.some((v, i) => v !== sprAmb[i])) {
    findings.push({ check: "TREND", code: "TREND_AMBIGUITY_MISMATCH", ref: `user:${userId}` });
  }

  const expMap = new Map(expected.subjects.map((s) => [s.subjectId, s]));
  const sprMap = new Map(spring.subjects.map((s) => [s.subjectId, s]));
  const allSubjects = [...new Set([...expMap.keys(), ...sprMap.keys()])].sort(cmpUtf16);
  for (const subjectId of allSubjects) {
    const e = expMap.get(subjectId);
    const a = sprMap.get(subjectId);
    if (
      e === undefined ||
      a === undefined ||
      e.latestExamId.toLowerCase() !== a.latestExamId.toLowerCase() ||
      e.lastThreeNetsChronological[0] !== a.lastThreeNetsChronological[0] ||
      e.lastThreeNetsChronological[1] !== a.lastThreeNetsChronological[1] ||
      e.lastThreeNetsChronological[2] !== a.lastThreeNetsChronological[2]
    ) {
      findings.push({ check: "TREND", code: "TREND_PROJECTION_MISMATCH", ref: `user:${userId}:subject:${subjectId}` });
    }
  }

  return {
    findings: sortAssessmentFindings(findings),
    trendSubjects: spring.subjects,
    ambiguousSubjectIds: ambiguous,
  };
}
