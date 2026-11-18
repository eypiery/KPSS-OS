/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T10, §4 W7-D1) — binds the AUTHORITATIVE progress-api formulas (`domain/sr-ladder.ts`,
 * `domain/mastery-calculator.ts`, imported read-only) to the frozen W0 fixtures, read in place:
 * `src/test/migration/fixtures/sr.fixture.json` (20 transitions + 8 level scores) and `mastery.fixture.json` (15 cases) —
 * the same 43 cases the Spring `LegacySrLadderFixtureParityTest` / `LegacyMasteryFixtureParityTest` replay against the Java
 * ports. A legacy formula change therefore fails here and in Spring, never only on one side.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SrItemStatus, SrReviewResult, SrStep } from "@kpss/contracts";
import { srStepToLevelScore, transitionSrItem } from "../domain/sr-ladder.js";
import { calculateMasteryScore } from "../domain/mastery-calculator.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const readFixture = (name: string) =>
  JSON.parse(readFileSync(path.join(REPO_ROOT, "src/test/migration/fixtures", name), "utf8")) as {
    meta: { totalCases: number };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [k: string]: any;
  };

const SR = readFixture("sr.fixture.json");
const MASTERY = readFixture("mastery.fixture.json");

interface SrTransitionCase {
  id: string;
  input: { currentStep: SrStep; today: string; result: SrReviewResult };
  expected: { stepAfter: number; nextReviewDate: string; statusAfter: string; lapseCountDelta: number };
}
interface SrScoringCase {
  id: string;
  input: { step: SrStep; status: SrItemStatus };
  expected: { levelScore: number };
}
interface MasteryCase {
  id: string;
  input: { last50AccuracyPct: number; srLevelScore: number; examNormPerf: number | null };
  expected: { score: number; components: unknown };
}

describe("W7-D1 legacy formula fixture parity (progress-api TS)", () => {
  it("sr-ladder.ts reproduces all 28 W0 SR cases (20 transitions + 8 level scores)", () => {
    const transitions = SR.transitions as SrTransitionCase[];
    const scoring = SR.scoring as SrScoringCase[];
    expect(transitions.length + scoring.length).toBe(28);
    expect(SR.meta.totalCases).toBe(28);
    for (const c of transitions) {
      expect(transitionSrItem(c.input), c.id).toEqual(c.expected);
    }
    for (const c of scoring) {
      expect(srStepToLevelScore(c.input.step, c.input.status), c.id).toBe(c.expected.levelScore);
    }
  });

  it("mastery-calculator.ts reproduces all 15 W0 mastery cases, score and components (incl. the .5 half-up cases)", () => {
    const cases = MASTERY.cases as MasteryCase[];
    expect(cases).toHaveLength(15);
    expect(MASTERY.meta.totalCases).toBe(15);
    let halfCases = 0;
    for (const c of cases) {
      const result = calculateMasteryScore(c.input);
      expect(result.score, c.id).toBe(c.expected.score);
      expect(result.components, c.id).toEqual(c.expected.components);
      const w = result.components.weights;
      const raw = w.ws * c.input.last50AccuracyPct + w.wr * c.input.srLevelScore + w.wd * (c.input.examNormPerf ?? 0);
      if (raw - Math.floor(raw) === 0.5) halfCases++;
    }
    expect(halfCases).toBeGreaterThanOrEqual(1);
  });

  it("the 43 cases are the ones the Spring fixture-parity tests read (same files, read in place)", () => {
    const javaDir = path.join(
      REPO_ROOT,
      "services/spring-platform/platform-learning/src/test/java/dev/kpssos/platform/learning/domain/legacy",
    );
    expect(readFileSync(path.join(javaDir, "LegacySrLadderFixtureParityTest.java"), "utf8")).toContain(
      "src/test/migration/fixtures/sr.fixture.json",
    );
    expect(readFileSync(path.join(javaDir, "LegacyMasteryFixtureParityTest.java"), "utf8")).toContain(
      "src/test/migration/fixtures/mastery.fixture.json",
    );
  });
});
