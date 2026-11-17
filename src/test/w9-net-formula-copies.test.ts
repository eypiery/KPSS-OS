/**
 * W9-L (WAVE9_EXECUTION_BRIEF §4 "W9-L", §1 C2) — the two legacy copies of the KPSS net formula agree on every frozen
 * net fixture, and the checker bites.
 *
 * Copies: `services/exams-api/src/domain/net-calculator.ts` (what exams-api stores in `exam_subject_results.net`) and
 * Core `src/domain/net.ts` (read-only for Wave 9). Fixture: `w9-net-fixtures.v1.json`, generated from both copies by
 * `scripts/assessment/generate-w9-fixtures.ts` (its `--check` is the drift guard). Wave 9's Spring `ScoringRuleV1`
 * (W9-D) is held to the same fixture.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { calculateNet as coreCalculateNet } from "@/domain/net";
import { calculateNet as examsApiCalculateNet } from "../../services/exams-api/src/domain/net-calculator";
import {
  W9_CORE_NET_COPY,
  W9_EXAMS_NET_COPY,
  W9_NET_FIXTURE,
  checkW9NetFormula,
  type W9NetFixtures,
} from "../../services/exams-api/src/__tests__/support/w9-legacy-capture";

const fixtures = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..", W9_NET_FIXTURE), "utf8")) as W9NetFixtures;

describe("W9-L net formula copies", () => {
  it("the fixture names both copies and covers zero, wrong-only quarter steps, negatives and the NUMERIC(5,2) bounds", () => {
    expect(fixtures.format).toBe("kpss-w9-net-fixtures/v1");
    expect(fixtures.copies).toEqual([W9_EXAMS_NET_COPY, W9_CORE_NET_COPY]);
    expect(fixtures.scale).toBe(2);
    const nets = fixtures.cases.map((c) => c.net);
    for (const expected of ["0.00", "-0.25", "-0.50", "-0.75", "-1.00", "0.75", "7.25", "120.00", "-30.00", "999.75", "-999.75"]) {
      expect(nets, expected).toContain(expected);
    }
    for (const c of fixtures.cases) expect(c.net, JSON.stringify(c)).toMatch(/^-?\d{1,3}\.\d{2}$/);
    expect(fixtures.cases.some((c) => c.blank > 0 && c.correct === 0 && c.wrong === 0 && c.net === "0.00")).toBe(true);
  });

  it("the exams-api copy reproduces every fixture case exactly", () => {
    expect(checkW9NetFormula(examsApiCalculateNet, fixtures)).toEqual([]);
  });

  it("the Core copy reproduces every fixture case exactly", () => {
    expect(checkW9NetFormula(coreCalculateNet, fixtures)).toEqual([]);
  });

  it("both copies return the identical number on every fixture input", () => {
    for (const c of fixtures.cases) {
      expect(Object.is(examsApiCalculateNet(c.correct, c.wrong), coreCalculateNet(c.correct, c.wrong)), JSON.stringify(c)).toBe(true);
    }
  });

  it("bite: a planted wrong/3 formula fails the check (and so would any copy that drifted to it)", () => {
    const planted = (correct: number, wrong: number) => correct - wrong / 3;
    const mismatches = checkW9NetFormula(planted, fixtures);
    expect(mismatches.length).toBeGreaterThan(0);
    expect(mismatches.some((m) => m.startsWith("(0, 3, 0) -> -1, expected -0.75"))).toBe(true);
    // a formula that counts blanks is caught too
    expect(checkW9NetFormula((correct, wrong) => correct - (wrong + 1) / 4, fixtures).length).toBeGreaterThan(0);
  });
});
