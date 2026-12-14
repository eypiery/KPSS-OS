/**
 * @fileoverview W9-B - the assessment-baseline caller ceiling (`service-auth.ts`, WAVE9_EXECUTION_BRIEF T9). The Spring
 * Assessment workload (`platform-assessment`) holds an Exams pair credential ONLY for
 * `assessment.get-historical-results-baseline`; every service-auth entry point refuses it unless the call site opts in
 * with `allowAssessmentBaselineCaller: true`, and that opt-in admits nobody else. The four existing ceilings
 * (projection-read-only, learner-state-evidence-only, learning-baseline-only, planner-baseline-only) are unchanged.
 * Synthetic callers and credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID, ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  ASSESSMENT_BASELINE_ONLY_CALLER_IDS,
  LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
  LEARNING_BASELINE_ONLY_CALLER_IDS,
  PLANNER_BASELINE_ONLY_CALLER_IDS,
  PROJECTION_READ_ONLY_CALLER_IDS,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isAssessmentBaselineOnlyCaller,
  isPlannerBaselineOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";
import * as serviceCore from "../index.js";

const CRED = {
  "platform-assessment": "synthetic-w9b-platform-assessment-credential",
  "platform-learning": "synthetic-w9b-platform-learning-credential",
  "platform-planner": "synthetic-w9b-platform-planner-credential",
  "platform-preparation": "synthetic-w9b-platform-preparation-credential",
  "read-api": "synthetic-w9b-read-api-credential",
  core: "synthetic-w9b-core-credential",
  "platform-assessment-ext": "synthetic-w9b-lookalike-credential",
} as const;
const LEGACY = "synthetic-w9b-legacy-universal-secret";
const NAME = "EXAMS_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });

function ctx(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "w9b-unit-request" } as RequestContext;
}
const own = (callerId: keyof typeof CRED): RequestContext => ctx(createServiceAuthHeaders({ callerId, credential: CRED[callerId] }));

function denialMessage(run: () => unknown): string {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(ServiceError);
    expect((e as ServiceError).statusCode).toBe(403);
    return (e as ServiceError).message;
  }
  throw new Error("expected a 403 denial");
}

describe("W9-B - the assessment-baseline-only caller set", () => {
  it("is exactly [platform-assessment] (= W9-C's ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID), frozen, exact-match only, exported from the package root", () => {
    expect(ASSESSMENT_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-assessment"]);
    expect(ASSESSMENT_BASELINE_ONLY_CALLER_IDS).toEqual([ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID]);
    expect(Object.isFrozen(ASSESSMENT_BASELINE_ONLY_CALLER_IDS)).toBe(true);
    expect(isAssessmentBaselineOnlyCaller("platform-assessment")).toBe(true);
    for (const other of ["platform-assessment-ext", "Platform-Assessment", "platform", "platform-planner", "platform-learning", "platform-preparation", "read-api", "core", ""]) {
      expect(isAssessmentBaselineOnlyCaller(other), other).toBe(false);
    }
    expect(serviceCore.ASSESSMENT_BASELINE_ONLY_CALLER_IDS).toBe(ASSESSMENT_BASELINE_ONLY_CALLER_IDS);
    expect(serviceCore.isAssessmentBaselineOnlyCaller).toBe(isAssessmentBaselineOnlyCaller);
  });

  it("the existing ceilings are unchanged and disjoint from it", () => {
    expect(PROJECTION_READ_ONLY_CALLER_IDS).toEqual(["read-api"]);
    expect(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS).toEqual(["platform-preparation"]);
    expect(LEARNING_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-learning"]);
    expect(PLANNER_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-planner"]);
    expect(isPlannerBaselineOnlyCaller("platform-assessment")).toBe(false);
    const all = [
      ...PROJECTION_READ_ONLY_CALLER_IDS,
      ...LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
      ...LEARNING_BASELINE_ONLY_CALLER_IDS,
      ...PLANNER_BASELINE_ONLY_CALLER_IDS,
      ...ASSESSMENT_BASELINE_ONLY_CALLER_IDS,
    ];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("W9-B - the central ceiling", () => {
  it("every service-auth entry point refuses platform-assessment without the explicit opt-in, with the generic message", () => {
    expect(authenticateServiceCaller(own("platform-assessment"), stage1)).toBe(false);
    expect(hasValidServiceAuth(own("platform-assessment"), stage1)).toBe(false);
    const asAssessment = denialMessage(() => requireServiceAuth(own("platform-assessment"), stage1));
    const wrong = denialMessage(() => requireServiceAuth(ctx(createServiceAuthHeaders({ callerId: "core", credential: "nope" })), stage1));
    expect(asAssessment).toBe(wrong);
  });

  it("the other four opt-ins (alone or together) do not admit platform-assessment", () => {
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowProjectionReadCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowLearnerStateEvidenceCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowLearningBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowPlannerBaselineCaller: true })).toBe(false);
    expect(
      authenticateServiceCaller(own("platform-assessment"), stage1, {
        allowProjectionReadCaller: true,
        allowLearnerStateEvidenceCaller: true,
        allowLearningBaselineCaller: true,
        allowPlannerBaselineCaller: true,
      }),
    ).toBe(false);
  });

  it("only the literal `true` opts in, and the assessment opt-in admits none of the other ceiling callers", () => {
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowAssessmentBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-assessment" });
    for (const other of ["read-api", "platform-preparation", "platform-learning", "platform-planner"] as const) {
      expect(authenticateServiceCaller(own(other), stage1, { allowAssessmentBaselineCaller: true }), other).toBe(false);
    }
    const sneaky = { allowAssessmentBaselineCaller: "true" } as unknown as { allowAssessmentBaselineCaller: boolean };
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, sneaky)).toBe(false);
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowAssessmentBaselineCaller: 1 as unknown as boolean })).toBe(false);
  });

  it("does not disturb other workloads or the other opt-ins, and Stage 0 never yields a platform-assessment principal", () => {
    expect(authenticateServiceCaller(own("core"), stage1)).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("platform-assessment-ext"), stage1)).toEqual({ type: "service", callerId: "platform-assessment-ext" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowProjectionReadCaller: true })).toEqual({ type: "service", callerId: "read-api" });
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearnerStateEvidenceCaller: true })).toEqual({ type: "service", callerId: "platform-preparation" });
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearningBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-learning" });
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowPlannerBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-planner" });
    const stage0Headers = ctx({ "x-service-auth": LEGACY, "x-service-caller": "platform-assessment" });
    expect(authenticateServiceCaller(stage0Headers, stage0, { allowAssessmentBaselineCaller: true })).toEqual({ type: "service", callerId: "stage0-legacy" });
  });
});
