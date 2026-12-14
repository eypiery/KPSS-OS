/**
 * W9-R — Independent TypeScript recomputation & launcher tests (WAVE9_EXECUTION_BRIEF §4 W9-R):
 *
 * 1. Recomputes the Java `AssessmentParityIndependentGoldenTest` projections (`clean`, `drift`, `ambiguous`,
 *    `no-comparable`) from the shared fixtures and asserts exact equality with the `.golden.json` files.
 * 2. Recomputes T7 canonical JSON and SHA-256 hashes over W9-L's frozen seed (`w9-legacy-seed.v1.json`) and asserts
 *    exact equality with `w9-historical-record-hashes.v1.json`.
 * 3. Evaluates `evaluateTrendRuleV1` over W9-L's seed and asserts exact match with W9-L's `/trend-inputs` golden in
 *    `w9-legacy-output-golden.json` (U1 tie -> AMBIGUOUS; tie shifted -> exact match; U2/U3/U4 -> empty).
 * 4. Bites on planted drift, missing records, ties, zero compared, and unaccounted users.
 * 5. Tests `scripts/assessment/run-parity.ts` argument validation, local-only URL guard, and missing classpath -> exit 3.
 * 6. Purity grep over all `src/lib/migration/assessment/*.ts` modules (no SQL, no DB client, no env, no I/O, no clock).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { HistoricalBaselineExamV1 } from "@kpss/contracts";
import { calculateNet as examsCalculateNet } from "../../services/exams-api/src/domain/net-calculator";
import {
  expectedAssessmentState,
  type AssessmentReconciliationInput,
} from "@/lib/migration/assessment/expected-assessment-state";
import { expectedHistoricalResultHash } from "@/lib/migration/assessment/expected-historical-results";
import { evaluateTrendRuleV1, type TrendCandidateInput } from "@/lib/migration/assessment/expected-trend-inputs";
import {
  ASSESSMENT_PARITY_CLI_CLASS,
  AssessmentParityRefusedError,
  assessmentParityCliArgs,
  parseAssessmentParityArgs,
  runAssessmentParity,
} from "../../scripts/assessment/run-parity";

const ROOT = path.resolve(__dirname, "../..");
const W9R = path.join(ROOT, "services/spring-platform/platform-assessment/src/test/resources/w9r");
const W9L = path.join(ROOT, "services/exams-api/src/__tests__/fixtures");
const read = (p: string) => readFileSync(p, "utf8");
const fixture = (name: string) => JSON.parse(read(path.join(W9R, `reconciliation-${name}.json`))) as AssessmentReconciliationInput;
const golden = (name: string) => JSON.parse(read(path.join(W9R, `reconciliation-${name}.golden.json`))) as Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const FIXTURES = [
  ["clean", "CLEAN"],
  ["drift", "DRIFT"],
  ["ambiguous", "AMBIGUOUS"],
  ["no-comparable", "NO_COMPARABLE_LEARNERS"],
] as const;

interface RawSeed {
  users: Array<{
    userId: string;
    import: null | {
      exams: Array<{
        id: string;
        date: string;
        name: string;
        publisher: string | null;
        type: string;
        durationMin: number | null;
        totalQuestions: number;
        note: string | null;
        createdAt: string;
        updatedAt: string;
      }>;
      examSubjectResults: Array<{ examId: string; subjectId: string; correct: number; wrong: number; blank: number }>;
      examTopicResults: Array<{ examId: string; topicId: string; correctCount: number; wrongCount: number; blankCount: number }>;
    };
  }>;
  deletions: Array<{ userId: string; examId: string }>;
}

function liveSeedExamsByUser(): Map<string, HistoricalBaselineExamV1[]> {
  const seed = JSON.parse(read(path.join(W9L, "w9-legacy-seed.v1.json"))) as RawSeed;
  const deleted = new Set(seed.deletions.map((d) => d.examId));
  const out = new Map<string, HistoricalBaselineExamV1[]>();
  for (const u of seed.users) {
    if (!u.import) {
      out.set(u.userId, []);
      continue;
    }
    const exams: HistoricalBaselineExamV1[] = [];
    for (const e of u.import.exams) {
      if (deleted.has(e.id)) continue;
      const subjects = u.import.examSubjectResults
        .filter((s) => s.examId === e.id)
        .map((s) => ({
          subjectId: s.subjectId,
          correct: s.correct,
          wrong: s.wrong,
          blank: s.blank,
          net: examsCalculateNet(s.correct, s.wrong),
        }));
      const topics = u.import.examTopicResults
        .filter((t) => t.examId === e.id)
        .map((t) => ({
          topicId: t.topicId,
          correctCount: t.correctCount,
          wrongCount: t.wrongCount,
          blankCount: t.blankCount,
        }));
      exams.push({
        id: e.id,
        userId: u.userId,
        date: e.date,
        name: e.name,
        publisher: e.publisher,
        note: e.note,
        type: e.type,
        durationMin: e.durationMin,
        totalQuestions: e.totalQuestions,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        subjects,
        topics,
      });
    }
    out.set(u.userId, exams);
  }
  return out;
}

describe("W9-R independent Assessment reconciliation recomputation", () => {
  it.each(FIXTURES)("fixture %s: TS recomputation equals Java golden exactly (verdict %s)", (name, verdict) => {
    const actual = expectedAssessmentState(fixture(name));
    expect(actual).toEqual(golden(name));
    expect(actual.verdict).toBe(verdict);
  });

  it("TS hashes over W9-L's seed equal W9-L's frozen w9-historical-record-hashes.v1.json", () => {
    const frozen = JSON.parse(read(path.join(W9L, "w9-historical-record-hashes.v1.json"))) as {
      recordCount: number;
      records: Array<{ id: string; userId: string; sha256: string; canonical: string }>;
    };
    const byId = new Map(frozen.records.map((r) => [r.id, r]));
    const liveExams = [...liveSeedExamsByUser().values()].flat();
    expect(liveExams).toHaveLength(frozen.recordCount);

    for (const exam of liveExams) {
      const expected = byId.get(exam.id)!;
      expect(expected, exam.id).toBeDefined();
      const actual = expectedHistoricalResultHash(exam);
      expect(actual.canonical).toBe(expected.canonical);
      expect(actual.sha256).toBe(expected.sha256);
    }
  });

  it("TS trend projection matches W9-L's /trend-inputs golden for every seed user (tie -> AMBIGUOUS)", () => {
    const goldenOut = JSON.parse(read(path.join(W9L, "w9-legacy-output-golden.json"))) as {
      captures: Array<{ path: string; body: { subjects: Array<{ subjectId: string; lastThreeNetsChronological: number[]; latestExamId: string }> } }>;
    };
    const trendBody = (userId: string) =>
      goldenOut.captures.find((c) => c.path === `/v1/internal/exams/trend-inputs?userId=${userId}`)!.body;

    const byUser = liveSeedExamsByUser();
    const u1 = "9a000000-0000-4000-8000-000000000001";
    const u1Exams = byUser.get(u1)!;
    const toCandidates = (exams: readonly HistoricalBaselineExamV1[]): TrendCandidateInput[] =>
      exams.flatMap((e) =>
        e.subjects.map((s) => ({
          examId: e.id,
          type: e.type,
          date: e.date,
          createdAt: e.createdAt,
          subjectId: s.subjectId,
          net: s.net,
        })),
      );

    // As-is U1 has a (date, createdAt) tie -> AMBIGUOUS for all 5 subjects
    const u1Raw = evaluateTrendRuleV1(toCandidates(u1Exams));
    expect(u1Raw.subjects).toEqual([]);
    expect(u1Raw.ambiguousSubjectIds).toEqual(trendBody(u1).subjects.map((s) => s.subjectId));

    // With the tie shifted by 1 microsecond either way -> matches golden exactly
    for (const tieId of ["9e000000-0001-4000-8000-000000000003", "9e000000-0001-4000-8000-000000000004"]) {
      const shifted = u1Exams.map((e) =>
        e.id === tieId ? { ...e, createdAt: "2026-07-05T09:30:00.250124Z" } : e,
      );
      const resolved = evaluateTrendRuleV1(toCandidates(shifted));
      expect(resolved.ambiguousSubjectIds).toEqual([]);
      expect(resolved.subjects).toEqual(
        trendBody(u1).subjects.map((s) => ({
          subjectId: s.subjectId,
          lastThreeNetsChronological: s.lastThreeNetsChronological.map((n) => n.toFixed(2)),
          latestExamId: s.latestExamId,
        })),
      );
    }

    // U2, U3, U4 -> empty
    for (const uid of [
      "9a000000-0000-4000-8000-000000000002",
      "9a000000-0000-4000-8000-000000000003",
      "9a000000-0000-4000-8000-000000000004",
    ]) {
      expect(trendBody(uid).subjects).toEqual([]);
      const ev = evaluateTrendRuleV1(toCandidates(byUser.get(uid)!));
      expect(ev.subjects).toEqual([]);
      expect(ev.ambiguousSubjectIds).toEqual([]);
    }
  });

  it("bites: planted change, missing record, unaccounted user, and zero compared", () => {
    const base = fixture("clean");

    // 1. One planted change -> 1 hash finding
    const mutated = clone(base);
    const springU1 = mutated.springUsers.find((u) => u.userId === "9a000000-0000-4000-8000-000000000001")!;
    (springU1.results[0]!.exam as { name: string }).name = "Genel Deneme 1 ";
    const mOut = expectedAssessmentState(mutated);
    expect(mOut.verdict).toBe("DRIFT");
    expect(mOut.learners[0]!.findings).toEqual([
      { check: "HISTORICAL_HASH", code: "RECORD_HASH_MISMATCH", ref: `exam:${springU1.results[0]!.exam.id}` },
    ]);

    // 2. Missing record -> count finding
    const missing = clone(base);
    (missing.springUsers[0]!.results as unknown[]).shift();
    const missOut = expectedAssessmentState(missing);
    expect(missOut.verdict).toBe("DRIFT");
    expect(missOut.learners[0]!.findings.some((f) => f.check === "HISTORICAL_COUNT" && f.code === "RESULT_COUNT_MISMATCH")).toBe(true);

    // 3. Unaccounted user -> global ACCOUNTING finding
    const unaccounted = clone(base);
    (unaccounted as { checkpoint: { skippedIneligible: number } }).checkpoint = { skippedIneligible: 0 };
    const unOut = expectedAssessmentState(unaccounted);
    expect(unOut.verdict).toBe("DRIFT");
    expect(unOut.unaccountedUsers).toBe(1);
    expect(unOut.globalFindings.some((f) => f.check === "ACCOUNTING" && f.code === "UNACCOUNTED_USERS")).toBe(true);

    // 4. Zero compared (all skipped) -> NO_COMPARABLE_LEARNERS
    const allSkipped = clone(base);
    (allSkipped as unknown as { baselineUsers: unknown[] }).baselineUsers = [allSkipped.baselineUsers[2]!];
    (allSkipped as unknown as { springUsers: unknown[] }).springUsers = [];
    expect(expectedAssessmentState(allSkipped).verdict).toBe("NO_COMPARABLE_LEARNERS");
  });

  it("run-parity launcher refuses non-local URLs and missing classpath fails with exit 3", async () => {
    const ok = [
      "--historical",
      "--grading",
      "--trend",
      "--baseline-url",
      "http://127.0.0.1:4100",
      "--backfill-jdbc-url",
      "jdbc:postgresql://127.0.0.1:54371/assessment",
      "--backfill-user",
      "kpss_assessment_backfill",
      "--run-key",
      "r1",
      "--out",
      "report.json",
    ];
    const parsed = parseAssessmentParityArgs(ok);
    const cliArgs = assessmentParityCliArgs(parsed);
    expect(cliArgs[0]).toBe("--enable");
    expect(cliArgs).toContain("--historical");
    expect(cliArgs).toContain("--grading");
    expect(cliArgs).toContain("--trend");
    expect(cliArgs).toContain("--grading-fixtures");
    expect(cliArgs).toContain("--pinned-fixture");
    expect(ASSESSMENT_PARITY_CLI_CLASS).toBe("dev.kpssos.platform.app.assessment.parity.AssessmentParityCli");

    const swap = (flag: string, value: string) => ok.map((v, i) => (ok[i - 1] === flag ? value : v));
    expect(() => parseAssessmentParityArgs(swap("--baseline-url", "http://exams.example.com"))).toThrow(AssessmentParityRefusedError);
    expect(() => parseAssessmentParityArgs(swap("--backfill-jdbc-url", "jdbc:postgresql://db.example.com/a"))).toThrow(/refused/);
    expect(() => parseAssessmentParityArgs(swap("--backfill-jdbc-url", "jdbc:postgresql://127.0.0.1/a?host=evil.com"))).toThrow(/allow-list/);

    const refused = await runAssessmentParity(swap("--baseline-url", "http://exams.example.com"), {});
    expect(refused.code).toBe(2);
    expect(refused.result).toBeNull();

    const missing = await runAssessmentParity([...ok, "--classpath-file", path.join(W9R, "no-such-classpath.txt")], {});
    expect(missing.code).toBe(3);
  });

  it("recomputation modules stay pure: no SQL, no DB client, no environment, no I/O, no clock", () => {
    for (const rel of [
      "src/lib/migration/assessment/expected-historical-results.ts",
      "src/lib/migration/assessment/expected-trend-inputs.ts",
      "src/lib/migration/assessment/expected-assessment-state.ts",
    ]) {
      const src = read(path.join(ROOT, rel));
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      for (const banned of [
        /\bSELECT\b/,
        /\bINSERT\b/,
        /\bUPDATE\b/,
        /\bDELETE\b/,
        /\bFROM\b/,
        /\bINTO\b/,
        /\b(?:DELETE\s+FROM|FROM|JOIN|INTO)\s+["'`]?(?:exams|exam_subject_results|exam_topic_results|assessment_result|result_section|result_topic)\b/i,
        /process\.env/,
        /from "node:/,
        /\bfetch\(/,
        /new Date\(/,
        /Date\.now\(/,
        /\.from\(/,
        /supabase/i,
        /drizzle/i,
      ]) {
        expect(code, `${rel} matched ${String(banned)}`).not.toMatch(banned);
      }
    }
  });
});
