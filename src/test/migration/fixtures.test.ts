/**
 * @fileoverview Validation tests for Wave 0 deterministic migration fixtures (W0-G1).
 *
 * Verifies that:
 * 1. Fixture format versions and metadata are intact.
 * 2. Deterministic domain fixtures cover mastery, spaced repetition, carryover, and net scoring.
 * 3. Legacy domain calculations match frozen expected fixture values with 100% parity.
 * 4. All fixtures are deterministic and independent of current wall-clock time.
 */

import { describe, expect, it } from "vitest";
import { calculateMasteryScore } from "@/domain/mastery";
import { srStepToLevelScore, transitionSrItem } from "@/domain/sr";
import { decideTaskCarry, shouldMoveForRestDay } from "@/domain/carryover";
import { calculateNet } from "@/domain/net";

import {
  FIXTURE_FORMAT_VERSION,
  masteryCases,
  masteryMeta,
  srMeta,
  srScoring,
  srTransitions,
  carryoverDecisions,
  carryoverMeta,
  carryoverRestDay,
  netCases,
  netMeta,
} from "./fixtures";

describe("W0-G1: Deterministic Domain Fixtures Metadata & Integrity", () => {
  it("all fixture suites have valid format version 1.0.0", () => {
    expect(masteryMeta.formatVersion).toBe(FIXTURE_FORMAT_VERSION);
    expect(srMeta.formatVersion).toBe(FIXTURE_FORMAT_VERSION);
    expect(carryoverMeta.formatVersion).toBe(FIXTURE_FORMAT_VERSION);
    expect(netMeta.formatVersion).toBe(FIXTURE_FORMAT_VERSION);
  });

  it("all fixture suites declare positive total cases matching array length", () => {
    expect(masteryCases.length).toBe(masteryMeta.totalCases);
    expect(srTransitions.length + srScoring.length).toBe(srMeta.totalCases);
    expect(carryoverDecisions.length + carryoverRestDay.length).toBe(carryoverMeta.totalCases);
    expect(netCases.length).toBe(netMeta.totalCases);
  });

  it("fixture suites have deterministic created_at timestamps", () => {
    const isIsoUtc = (str: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(str);
    expect(isIsoUtc(masteryMeta.createdAt)).toBe(true);
    expect(isIsoUtc(srMeta.createdAt)).toBe(true);
    expect(isIsoUtc(carryoverMeta.createdAt)).toBe(true);
    expect(isIsoUtc(netMeta.createdAt)).toBe(true);
  });
});

describe("W0-G1: Mastery Fixture Parity Verification", () => {
  it.each(masteryCases)("$id: $name", (testCase) => {
    const actual = calculateMasteryScore(testCase.input);
    expect(actual.score).toBe(testCase.expected.score);
    expect(actual.components.accuracy).toBe(testCase.expected.components.accuracy);
    expect(actual.components.srLevel).toBe(testCase.expected.components.srLevel);
    expect(actual.components.exam).toBe(testCase.expected.components.exam);
    expect(actual.components.weights).toEqual(testCase.expected.components.weights);
  });

  it("mastery calculation is deterministic across repeated runs", () => {
    for (let i = 0; i < 50; i++) {
      for (const testCase of masteryCases) {
        const actual = calculateMasteryScore(testCase.input);
        expect(actual.score).toBe(testCase.expected.score);
      }
    }
  });
});

describe("W0-G1: Spaced Repetition (SR) Fixture Parity Verification", () => {
  describe("Ladder Transitions", () => {
    it.each(srTransitions)("$id: $name", (testCase) => {
      const actual = transitionSrItem(testCase.input);
      expect(actual.stepAfter).toBe(testCase.expected.stepAfter);
      expect(actual.nextReviewDate).toBe(testCase.expected.nextReviewDate);
      expect(actual.statusAfter).toBe(testCase.expected.statusAfter);
      expect(actual.lapseCountDelta).toBe(testCase.expected.lapseCountDelta);
    });
  });

  describe("Mastery Level Scoring", () => {
    it.each(srScoring)("$id: $name", (testCase) => {
      const actual = srStepToLevelScore(testCase.input.step, testCase.input.status);
      expect(actual).toBe(testCase.expected.levelScore);
    });
  });

  it("SR transitions are independent of wall-clock time and completely deterministic", () => {
    for (let i = 0; i < 50; i++) {
      for (const testCase of srTransitions) {
        const actual = transitionSrItem(testCase.input);
        expect(actual).toEqual(testCase.expected);
      }
    }
  });
});

describe("W0-G1: Carryover Fixture Parity Verification", () => {
  describe("Task Carry Decisions", () => {
    it.each(carryoverDecisions)("$id: $name", (testCase) => {
      const actual = decideTaskCarry(testCase.input);
      expect(actual.action).toBe(testCase.expected.action);
      if (actual.action === "carry") {
        expect(actual.targetQuestions).toBe(testCase.expected.targetQuestions);
      }
    });
  });

  describe("Rest Day Movement", () => {
    it.each(carryoverRestDay)("$id: $name", (testCase) => {
      const actual = shouldMoveForRestDay(testCase.input.status);
      expect(actual).toBe(testCase.expected.shouldMove);
    });
  });

  it("carryover decisions are deterministic across repeated evaluations", () => {
    for (let i = 0; i < 50; i++) {
      for (const testCase of carryoverDecisions) {
        const actual = decideTaskCarry(testCase.input);
        expect(actual.action).toBe(testCase.expected.action);
      }
    }
  });
});

describe("W0-G1: Net Scoring Fixture Parity Verification", () => {
  it.each(netCases)("$id: $name", (testCase) => {
    const actual = calculateNet(testCase.input.correct, testCase.input.wrong);
    expect(actual).toBe(testCase.expected.net);
  });

  it("net calculations are deterministic and exact", () => {
    for (let i = 0; i < 50; i++) {
      for (const testCase of netCases) {
        const actual = calculateNet(testCase.input.correct, testCase.input.wrong);
        expect(actual).toBe(testCase.expected.net);
      }
    }
  });
});
