/**
 * @fileoverview Validation tests for Wave 0 Critical Journey Harness (W0-G3 / W0-X3 HIGH-1).
 *
 * Verifies that:
 * 1. Registry contains EXACTLY 24 canonical M38 journey entries.
 * 2. All 24 canonical names are represented exactly once.
 * 3. No canonical gate is hidden inside another combined entry.
 * 4. Every runnable entry points to a real executable test and valid route.
 * 5. Every future entry has an explicit blocker reason.
 * 6. MANIFEST validation can never produce a per-journey PASS verdict.
 * 7. EXECUTION evaluation marks a runnable journey PASS *only* with real evidence
 *    that it executed and passed; with no evidence it is NOT_EXECUTED.
 * 8. FUTURE_CONTEXT_REQUIRED entries are always GATE_PENDING — even if evidence
 *    lies and claims they passed.
 * 9. create Preparation != switch Preparation; start/submit/grading Assessment
 *    distinct; suspension != reactivation != deletion; AI tutor != tool mutation;
 *    study session != question answer; lesson content != practice question.
 */

import { describe, expect, it } from "vitest";
import {
  CANONICAL_M38_JOURNEY_NAMES,
  CRITICAL_JOURNEYS,
  assertWaveCutoverReadiness,
  evaluateCriticalJourneyExecution,
  getFutureContextJourneys,
  getJourneyByCanonicalM38Name,
  getRunnableJourneys,
  parsePlaywrightJsonReport,
  validateJourneyManifest,
} from "./e2e";
import type { JourneyExecutionEvidence } from "./e2e";

const RUNNABLE_GATE_IDS = [
  "CJ-AUTH-LOGIN",
  "CJ-LEARN-STUDY-SESSION",
  "CJ-LEARN-QUESTION-ANSWER",
  "CJ-LEARN-SR-REVIEW",
  "CJ-LEARN-WRONG-ANSWER",
  "CJ-PLAN-DAILY-PROGRAM",
  "CJ-LEARN-DASHBOARD",
  "CJ-CONTENT-LESSON-READ",
  "CJ-CONTENT-PRACTICE-QUESTION",
  "CJ-AI-TUTOR",
  "CJ-SOCIAL-FEED",
  "CJ-GAME-SESSION",
  "CJ-ACCOUNT-DELETION",
  "CJ-ACCOUNT-DATA-EXPORT",
] as const;

const FUTURE_CANONICAL_NAMES = [
  "create Preparation",
  "switch Preparation",
  "historical Preparation read",
  "start Assessment",
  "submit Assessment",
  "grading",
  "AI-authorized tool mutation",
  "Notification",
  "account suspension",
  "reactivation",
] as const;

/** Synthetic "everything passed" evidence for the 14 runnable gates. */
function allPassEvidence(): JourneyExecutionEvidence {
  return Object.fromEntries(
    RUNNABLE_GATE_IDS.map((id) => [
      id,
      { gateId: id, outcome: "passed" as const, durationMs: 1234, sourceTitle: `[${id}] synthetic` },
    ]),
  );
}

describe("W0-G3: 24-Gate Manifest Completeness & Canonical Uniqueness", () => {
  it("registry contains exactly 24 canonical M38 journey entries", () => {
    expect(CRITICAL_JOURNEYS.length).toBe(24);
    expect(CANONICAL_M38_JOURNEY_NAMES.length).toBe(24);
  });

  it("all 24 canonical names are represented exactly once", () => {
    const registryNames = CRITICAL_JOURNEYS.map((j) => j.canonicalM38Name);
    expect(registryNames.length).toBe(24);
    for (const expectedName of CANONICAL_M38_JOURNEY_NAMES) {
      const occurrences = registryNames.filter((n) => n === expectedName);
      expect(occurrences.length).toBe(1);
    }
  });

  it("all journey IDs are strictly unique", () => {
    const ids = CRITICAL_JOURNEYS.map((j) => j.id);
    expect(new Set(ids).size).toBe(24);
  });

  it("every journey defines all mandatory descriptor fields", () => {
    for (const journey of CRITICAL_JOURNEYS) {
      expect(journey.id).toMatch(/^CJ-[A-Z]+-[A-Z0-9-]+$/);
      expect(journey.canonicalM38Name.length).toBeGreaterThan(2);
      expect(journey.name.length).toBeGreaterThan(5);
      expect(journey.owningContext.length).toBeGreaterThan(2);
      expect(["Spring Boot", "Node.js", "Go", "External (Supabase Auth)"]).toContain(
        journey.targetRuntime,
      );
      expect(["CURRENTLY_RUNNABLE", "FUTURE_CONTEXT_REQUIRED"]).toContain(journey.status);
      expect(journey.cutoverGate).toMatch(/^Wave \d+/);
      expect(["e2e_browser", "api_integration", "future_gate"]).toContain(journey.verificationMode);
    }
  });
});

describe("W0-G3: Explicit Separation of Distinct Gates (No Collapsing)", () => {
  it("create Preparation != switch Preparation", () => {
    const createPrep = getJourneyByCanonicalM38Name("create Preparation");
    const switchPrep = getJourneyByCanonicalM38Name("switch Preparation");
    expect(createPrep!.id).not.toBe(switchPrep!.id);
    expect(createPrep!.status).toBe("FUTURE_CONTEXT_REQUIRED");
    expect(switchPrep!.status).toBe("FUTURE_CONTEXT_REQUIRED");
  });

  it("start Assessment != submit Assessment != grading", () => {
    const startAssess = getJourneyByCanonicalM38Name("start Assessment");
    const submitAssess = getJourneyByCanonicalM38Name("submit Assessment");
    const grading = getJourneyByCanonicalM38Name("grading");
    expect(new Set([startAssess!.id, submitAssess!.id, grading!.id]).size).toBe(3);
    expect(startAssess!.status).toBe("FUTURE_CONTEXT_REQUIRED");
    expect(submitAssess!.status).toBe("FUTURE_CONTEXT_REQUIRED");
    expect(grading!.status).toBe("FUTURE_CONTEXT_REQUIRED");
  });

  it("account suspension != reactivation != deletion", () => {
    const suspension = getJourneyByCanonicalM38Name("account suspension");
    const reactivation = getJourneyByCanonicalM38Name("reactivation");
    const deletion = getJourneyByCanonicalM38Name("deletion");
    expect(new Set([suspension!.id, reactivation!.id, deletion!.id]).size).toBe(3);
    expect(suspension!.status).toBe("FUTURE_CONTEXT_REQUIRED");
    expect(reactivation!.status).toBe("FUTURE_CONTEXT_REQUIRED");
    expect(deletion!.status).toBe("CURRENTLY_RUNNABLE");
  });

  it("AI tutor != AI-authorized tool mutation", () => {
    const tutor = getJourneyByCanonicalM38Name("AI tutor");
    const mutation = getJourneyByCanonicalM38Name("AI-authorized tool mutation");
    expect(tutor!.id).not.toBe(mutation!.id);
    expect(tutor!.status).toBe("CURRENTLY_RUNNABLE");
    expect(mutation!.status).toBe("FUTURE_CONTEXT_REQUIRED");
  });

  it("study session != question answer", () => {
    const studySession = getJourneyByCanonicalM38Name("study session");
    const questionAnswer = getJourneyByCanonicalM38Name("question answer");
    expect(studySession!.id).not.toBe(questionAnswer!.id);
    expect(studySession!.status).toBe("CURRENTLY_RUNNABLE");
    expect(questionAnswer!.status).toBe("CURRENTLY_RUNNABLE");
  });

  it("lesson content != practice question", () => {
    const lessonContent = getJourneyByCanonicalM38Name("lesson content");
    const practiceQuestion = getJourneyByCanonicalM38Name("practice question");
    expect(lessonContent!.id).not.toBe(practiceQuestion!.id);
    expect(lessonContent!.status).toBe("CURRENTLY_RUNNABLE");
    expect(practiceQuestion!.status).toBe("CURRENTLY_RUNNABLE");
  });
});

describe("W0-G3 / W0-X3 HIGH-1: MANIFEST validation is structural only", () => {
  it("the registry manifest is structurally valid (24 = 14 runnable + 10 future, all mapped)", () => {
    const m = validateJourneyManifest();
    expect(m.valid).toBe(true);
    expect(m.issues).toEqual([]);
    expect(m.totalJourneys).toBe(24);
    expect(m.runnableJourneys).toBe(14);
    expect(m.futureContextJourneys).toBe(10);
    expect(m.everyRunnableHasExecutableEntry).toBe(true);
    expect(m.everyRunnableHasRoutePath).toBe(true);
    expect(m.everyFutureHasBlockerReason).toBe(true);
    expect(m.duplicateIds).toEqual([]);
    expect(m.canonicalNameCoverageGaps).toEqual([]);
  });

  it("manifest validation exposes NO per-journey PASS/FAIL verdict", () => {
    const m = validateJourneyManifest();
    // The shape carries only structural booleans + issue strings — nothing that
    // could be read as "this journey passed".
    expect(m).not.toHaveProperty("results");
    expect(m).not.toHaveProperty("passed");
    expect(JSON.stringify(m)).not.toMatch(/"(PASS|FAIL)"/);
  });

  it("every runnable entry points to a real executable test and valid route", () => {
    for (const journey of getRunnableJourneys()) {
      expect(typeof journey.executableTestEntry).toBe("string");
      expect(journey.executableTestEntry).not.toBeNull();
      expect(journey.routePath).toMatch(/^\//);
    }
  });

  it("every future entry has an explicit reason, null test entry and null route", () => {
    for (const journey of getFutureContextJourneys()) {
      expect(journey.executableTestEntry).toBeNull();
      expect(journey.routePath).toBeNull();
      expect(journey.blockerReason!.length).toBeGreaterThan(20);
    }
  });
});

describe("W0-X3 HIGH-1: EXECUTION evaluation cannot fabricate a PASS", () => {
  it("with NO execution evidence, every runnable journey is NOT_EXECUTED — never PASS", () => {
    const summary = evaluateCriticalJourneyExecution(null);

    expect(summary.executionEvidenceProvided).toBe(false);
    expect(summary.passed).toBe(0);
    expect(summary.notExecuted).toBe(14);
    expect(summary.failed).toBe(0);
    expect(summary.gatesPending).toBe(10);
    expect(summary.allRunnableJourneysProven).toBe(false);

    const runnableResults = summary.results.filter((r) =>
      RUNNABLE_GATE_IDS.includes(r.journeyId as (typeof RUNNABLE_GATE_IDS)[number]),
    );
    expect(runnableResults).toHaveLength(14);
    for (const r of runnableResults) {
      expect(r.status).toBe("NOT_EXECUTED");
      expect(r.executed).toBe(false);
    }
    // No result anywhere in a no-evidence run may be PASS.
    expect(summary.results.some((r) => r.status === "PASS")).toBe(false);
  });

  it("an empty evidence map is treated exactly like no evidence", () => {
    const summary = evaluateCriticalJourneyExecution({});
    expect(summary.executionEvidenceProvided).toBe(false);
    expect(summary.passed).toBe(0);
    expect(summary.notExecuted).toBe(14);
  });

  it("with real all-pass evidence, the 14 runnable journeys are PASS and 10 future stay GATE_PENDING", () => {
    const summary = evaluateCriticalJourneyExecution(allPassEvidence());

    expect(summary.executionEvidenceProvided).toBe(true);
    expect(summary.passed).toBe(14);
    expect(summary.failed).toBe(0);
    expect(summary.notExecuted).toBe(0);
    expect(summary.gatesPending).toBe(10);
    expect(summary.allRunnableJourneysProven).toBe(true);

    for (const r of summary.results) {
      if (RUNNABLE_GATE_IDS.includes(r.journeyId as (typeof RUNNABLE_GATE_IDS)[number])) {
        expect(r.status).toBe("PASS");
        expect(r.executed).toBe(true);
      }
    }
  });

  it("a runnable journey whose evidence says failed/timedOut becomes FAIL, not PASS", () => {
    const evidence: JourneyExecutionEvidence = {
      ...allPassEvidence(),
      "CJ-LEARN-SR-REVIEW": {
        gateId: "CJ-LEARN-SR-REVIEW",
        outcome: "failed",
        sourceTitle: "[CJ-LEARN-SR-REVIEW] ladder transition",
      },
    };
    const summary = evaluateCriticalJourneyExecution(evidence);

    expect(summary.passed).toBe(13);
    expect(summary.failed).toBe(1);
    expect(summary.allRunnableJourneysProven).toBe(false);

    const sr = summary.results.find((r) => r.journeyId === "CJ-LEARN-SR-REVIEW");
    expect(sr?.status).toBe("FAIL");
  });

  it("a runnable journey the executor skipped becomes SKIPPED_CREDENTIALS_ABSENT, not PASS", () => {
    const evidence: JourneyExecutionEvidence = {
      ...allPassEvidence(),
      "CJ-AI-TUTOR": {
        gateId: "CJ-AI-TUTOR",
        outcome: "skipped",
        sourceTitle: "[CJ-AI-TUTOR] deterministic provider",
      },
    };
    const summary = evaluateCriticalJourneyExecution(evidence);

    expect(summary.passed).toBe(13);
    expect(summary.skippedCredentialsAbsent).toBe(1);
    expect(summary.allRunnableJourneysProven).toBe(false);
    expect(summary.results.find((r) => r.journeyId === "CJ-AI-TUTOR")?.status).toBe(
      "SKIPPED_CREDENTIALS_ABSENT",
    );
  });

  it("evidence that lies about a FUTURE gate cannot make it PASS — it stays GATE_PENDING", () => {
    const evidence: JourneyExecutionEvidence = {
      ...allPassEvidence(),
      // forge a "passed" record for a future-context gate
      "CJ-PREP-CREATE": {
        gateId: "CJ-PREP-CREATE",
        outcome: "passed",
        sourceTitle: "[CJ-PREP-CREATE] forged",
      },
    };
    const summary = evaluateCriticalJourneyExecution(evidence);

    expect(summary.gatesPending).toBe(10);
    const prep = summary.results.find((r) => r.journeyId === "CJ-PREP-CREATE");
    expect(prep?.status).toBe("GATE_PENDING");
    expect(prep?.blockerReason).toBeDefined();
    // still only the 14 real runnable gates passed
    expect(summary.passed).toBe(14);
  });

  it("FUTURE_CONTEXT_REQUIRED journeys are all GATE_PENDING with a blocker reason", () => {
    const summary = evaluateCriticalJourneyExecution(allPassEvidence());
    const futureResults = summary.results.filter((r) =>
      FUTURE_CANONICAL_NAMES.includes(r.canonicalM38Name as (typeof FUTURE_CANONICAL_NAMES)[number]),
    );
    expect(futureResults).toHaveLength(10);
    for (const res of futureResults) {
      expect(res.status).toBe("GATE_PENDING");
      expect(res.blockerReason).toBeDefined();
    }
  });
});

describe("W0-X3 HIGH-1: Playwright JSON report -> execution evidence", () => {
  it("maps CJ-* tagged spec titles to per-gate outcomes; worst outcome wins", () => {
    const report = {
      suites: [
        {
          title: "e2e/migration-critical-journeys.spec.ts",
          specs: [
            { title: "[CJ-AUTH-LOGIN] real credential login", ok: true, tests: [{ status: "expected", results: [{ status: "passed" }] }] },
            { title: "[CJ-LEARN-SR-REVIEW] ladder transition", ok: false, tests: [{ status: "unexpected", results: [{ status: "failed" }] }] },
            { title: "[CJ-AI-TUTOR] deterministic provider", ok: true, tests: [{ status: "skipped", results: [{ status: "skipped" }] }] },
            { title: "not a journey spec", ok: true, tests: [{ status: "expected", results: [{ status: "passed" }] }] },
          ],
          suites: [
            {
              title: "nested",
              specs: [
                { title: "[CJ-AUTH-LOGIN] session persists after reload", ok: false, tests: [{ status: "unexpected", results: [{ status: "timedOut" }] }] },
              ],
            },
          ],
        },
      ],
    };

    const evidence = parsePlaywrightJsonReport(report);

    // CJ-AUTH-LOGIN appeared twice (passed + timedOut) -> worst (failed) wins
    expect(evidence["CJ-AUTH-LOGIN"].outcome).toBe("failed");
    expect(evidence["CJ-LEARN-SR-REVIEW"].outcome).toBe("failed");
    expect(evidence["CJ-AI-TUTOR"].outcome).toBe("skipped");
    // untagged spec is not a gate
    expect(Object.keys(evidence)).toEqual(
      expect.arrayContaining(["CJ-AUTH-LOGIN", "CJ-LEARN-SR-REVIEW", "CJ-AI-TUTOR"]),
    );
    expect(Object.keys(evidence)).toHaveLength(3);
  });

  it("a fully-passing report round-trips into an all-runnable-proven evaluation", () => {
    const report = {
      suites: [
        {
          title: "e2e/migration-critical-journeys.spec.ts",
          specs: RUNNABLE_GATE_IDS.map((id) => ({
            title: `[${id}] semantic proof`,
            ok: true,
            tests: [{ status: "expected", results: [{ status: "passed" }] }],
          })),
        },
      ],
    };
    const summary = evaluateCriticalJourneyExecution(parsePlaywrightJsonReport(report));
    expect(summary.passed).toBe(14);
    expect(summary.gatesPending).toBe(10);
    expect(summary.allRunnableJourneysProven).toBe(true);
  });

  it("an empty / malformed report yields no evidence -> no fabricated PASS", () => {
    expect(parsePlaywrightJsonReport(null)).toEqual({});
    expect(parsePlaywrightJsonReport({})).toEqual({});
    expect(parsePlaywrightJsonReport({ suites: [] })).toEqual({});
    const summary = evaluateCriticalJourneyExecution(parsePlaywrightJsonReport({}));
    expect(summary.passed).toBe(0);
    expect(summary.notExecuted).toBe(14);
  });
});

describe("W0-G3: Wave cutover capability readiness (manifest-level, not an execution pass)", () => {
  it("detects unbuilt future-context gates per wave without implying anything about passing", () => {
    const wave0 = assertWaveCutoverReadiness("Wave 0 - Safety baseline");
    expect(wave0.capabilitiesBuilt).toBe(true);
    expect(wave0.unbuiltJourneys.length).toBe(0);

    const wave2 = assertWaveCutoverReadiness("Wave 2 - Account Lifecycle");
    expect(wave2.capabilitiesBuilt).toBe(false);
    expect(wave2.unbuiltJourneys.map((j) => j.canonicalM38Name)).toEqual([
      "account suspension",
      "reactivation",
    ]);

    const wave3 = assertWaveCutoverReadiness("Wave 3 - Preparation & Catalog");
    expect(wave3.capabilitiesBuilt).toBe(false);
    expect(wave3.unbuiltJourneys.map((j) => j.canonicalM38Name)).toEqual([
      "create Preparation",
      "switch Preparation",
      "historical Preparation read",
    ]);

    const wave9 = assertWaveCutoverReadiness("Wave 9 - Assessment");
    expect(wave9.capabilitiesBuilt).toBe(false);
    expect(wave9.unbuiltJourneys.map((j) => j.canonicalM38Name)).toEqual([
      "start Assessment",
      "submit Assessment",
      "grading",
    ]);
  });
});
