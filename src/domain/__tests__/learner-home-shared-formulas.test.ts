import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as contracts from "@kpss/contracts";
import * as discipline from "../discipline";
import * as report from "../report";

/**
 * W4-O — the pure dashboard formulas have ONE implementation
 * (`packages/contracts/src/learner-home-metrics.ts`), shared by the BFF and
 * read-api. `@/domain/discipline` and `@/domain/report` re-export it, so every
 * existing import keeps working and no second copy can drift.
 */
const ROOT = path.resolve(__dirname, "../../..");
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");

describe("W4-O — @/domain re-exports the shared formulas (single implementation)", () => {
  it("calculateDisciplineScore and computeStreakEndingAt ARE the @kpss/contracts functions", () => {
    expect(discipline.calculateDisciplineScore).toBe(contracts.calculateDisciplineScore);
    expect(report.computeStreakEndingAt).toBe(contracts.computeStreakEndingAt);
  });

  it("neither domain module carries a second implementation", () => {
    for (const rel of ["src/domain/discipline.ts", "src/domain/report.ts"]) {
      const text = read(rel);
      expect(text, rel).not.toMatch(/function\s+calculateDisciplineScore\b/);
      expect(text, rel).not.toMatch(/function\s+computeStreakEndingAt\b/);
      expect(text, rel).not.toMatch(/function\s+cappedRatio\b/);
      expect(text, rel).not.toMatch(/0\.5\s*\*\s*taskRatio/);
    }
    expect(read("src/domain/discipline.ts")).toMatch(/export \{ calculateDisciplineScore \} from "@kpss\/contracts";/);
    expect(read("src/domain/report.ts")).toMatch(/export \{ computeStreakEndingAt \} from "@kpss\/contracts";/);
  });

  it("the shared day discipline helper equals the canonical daily formula (deriveDailyMetrics with reviews 0/0)", () => {
    const neutralCases = [true, false];
    for (const isNeutralDay of neutralCases) {
      for (const tasksTotal of [0, 1, 4, 7]) {
        for (let tasksCompleted = 0; tasksCompleted <= tasksTotal; tasksCompleted++) {
          for (const [questionsTarget, totalQuestions] of [
            [0, 0],
            [0, 25],
            [100, 0],
            [100, 37],
            [100, 250],
          ]) {
            const snapshot = report.deriveDailyMetrics({
              totalQuestions,
              totalCorrect: 0,
              totalWrong: 0,
              totalBlank: 0,
              perSubject: {},
              studyMinutes: 0,
              tasksTotal,
              tasksCompleted,
              tasksCarried: 0,
              questionsTarget,
              reviewsDue: 0,
              reviewsDone: 0,
              isNeutralDay,
              previousStreak: 0,
            });
            expect(
              contracts.computeLearnerHomeDisciplineScore({
                isNeutralDay,
                tasksTotal,
                tasksCompleted,
                questionsTarget,
                questionsActual: totalQuestions,
              }),
            ).toBe(snapshot.disciplineScore);
          }
        }
      }
    }
  });

  it("the canonical daily formula still uses the shared day rules (neutral = buffer | rest | sinav; reviews 0/0; streak from day states)", () => {
    const text = read("src/application/daily-metrics.ts");
    expect(text).toContain('const isNeutralDay = planner.isBuffer || planner.isRestDay || planner.phase === "sinav";');
    expect(text).toMatch(/reviewsDue: 0,\s*\n\s*reviewsDone: 0,/);
    expect(text).toContain("computeStreakEndingAt(");
    const inputs = read("src/lib/resnapshot-inputs.ts");
    expect(inputs).toContain("isActive: s.hasCompletedTask || (activityByDate.get(s.date) ?? 0) > 0,");
  });
});
