/**
 * @fileoverview W10-H — the central AI-platform-read-only caller ceiling (`service-auth.ts`, WAVE10_EXECUTION_BRIEF §4 "W10-H").
 *
 * The AI platform workload (`ai-api`) holds owner pair credentials solely for its allowlisted context-read routes
 * (progress `ai-context`, exams `ai-context`, settings user, planner today, read-api AI learner context, plus any
 * bound Command route). Every `service-auth` entry point refuses `ai-api` centrally unless the call site opts in with
 * `{ allowAiPlatformReadCaller: true }`, and that opt-in admits nobody else. The five existing ceilings are unchanged.
 * Synthetic callers and credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  AI_PLATFORM_READ_ONLY_CALLER_IDS,
  ASSESSMENT_BASELINE_ONLY_CALLER_IDS,
  LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
  LEARNING_BASELINE_ONLY_CALLER_IDS,
  PLANNER_BASELINE_ONLY_CALLER_IDS,
  PROJECTION_READ_ONLY_CALLER_IDS,
  SERVICE_AUTH_HEADER,
  SERVICE_CALLER_HEADER,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isAiPlatformReadOnlyCaller,
  isAssessmentBaselineOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";
import * as serviceCore from "../index.js";

const CRED = {
  "ai-api": "synthetic-w10h-ai-api-credential",
  "read-api": "synthetic-w10h-read-api-credential",
  "platform-preparation": "synthetic-w10h-platform-preparation-credential",
  "platform-learning": "synthetic-w10h-platform-learning-credential",
  "platform-planner": "synthetic-w10h-platform-planner-credential",
  "platform-assessment": "synthetic-w10h-platform-assessment-credential",
  core: "synthetic-w10h-core-credential",
  "ai-api-ext": "synthetic-w10h-lookalike-credential",
} as const;
const LEGACY = "synthetic-w10h-legacy-universal-secret";
const NAME = "OWNER_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });
const unavailable: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: undefined, configName: NAME });

function ctx(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "w10h-unit-request" } as RequestContext;
}

const own = (callerId: keyof typeof CRED): RequestContext => ctx(createServiceAuthHeaders({ callerId, credential: CRED[callerId] }));

function forbidden(run: () => unknown): ServiceError {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(ServiceError);
    expect((e as ServiceError).statusCode).toBe(403);
    expect((e as ServiceError).code).toBe("FORBIDDEN");
    return e as ServiceError;
  }
  throw new Error("expected a 403 denial");
}

describe("W10-H — the AI-platform-read-only caller set", () => {
  it("is exactly [ai-api], frozen, exact-match only, exported from the package root", () => {
    expect(AI_PLATFORM_READ_ONLY_CALLER_IDS).toEqual(["ai-api"]);
    expect(Object.isFrozen(AI_PLATFORM_READ_ONLY_CALLER_IDS)).toBe(true);
    expect(isAiPlatformReadOnlyCaller("ai-api")).toBe(true);
    for (const other of [
      "ai-api-ext",
      "ai-api2",
      "Ai-Api",
      "ai",
      "aiapi",
      "core",
      "read-api",
      "platform-preparation",
      "platform-learning",
      "platform-planner",
      "platform-assessment",
      "stage0-legacy",
      "",
    ]) {
      expect(isAiPlatformReadOnlyCaller(other), other).toBe(false);
    }
    expect(serviceCore.AI_PLATFORM_READ_ONLY_CALLER_IDS).toBe(AI_PLATFORM_READ_ONLY_CALLER_IDS);
    expect(serviceCore.isAiPlatformReadOnlyCaller).toBe(isAiPlatformReadOnlyCaller);
  });

  it("the five existing ceilings are unchanged and disjoint from it", () => {
    expect(PROJECTION_READ_ONLY_CALLER_IDS).toEqual(["read-api"]);
    expect(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS).toEqual(["platform-preparation"]);
    expect(LEARNING_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-learning"]);
    expect(PLANNER_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-planner"]);
    expect(ASSESSMENT_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-assessment"]);
    expect(isAssessmentBaselineOnlyCaller("ai-api")).toBe(false);
    const all = [
      ...PROJECTION_READ_ONLY_CALLER_IDS,
      ...LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
      ...LEARNING_BASELINE_ONLY_CALLER_IDS,
      ...PLANNER_BASELINE_ONLY_CALLER_IDS,
      ...ASSESSMENT_BASELINE_ONLY_CALLER_IDS,
      ...AI_PLATFORM_READ_ONLY_CALLER_IDS,
    ];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("W10-H — the central ceiling", () => {
  it("every service-auth entry point refuses ai-api without the explicit opt-in, with the generic 403 invalid-credential body", () => {
    expect(authenticateServiceCaller(own("ai-api"), stage1)).toBe(false);
    expect(hasValidServiceAuth(own("ai-api"), stage1)).toBe(false);
    const asAi = forbidden(() => requireServiceAuth(own("ai-api"), stage1));
    const wrong = forbidden(() =>
      requireServiceAuth(ctx(createServiceAuthHeaders({ callerId: "core", credential: "synthetic-wrong" })), stage1),
    );
    expect(asAi.message).toBe("Invalid service authentication credential.");
    expect(asAi.message).toBe(wrong.message);
    expect(asAi.code).toBe(wrong.code);
    expect(asAi.statusCode).toBe(wrong.statusCode);
    expect(asAi.message).not.toMatch(/ai-api|ceiling|allow/i);
  });

  it("the other five opt-ins (alone or together) do not admit ai-api", () => {
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowProjectionReadCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowLearnerStateEvidenceCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowLearningBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowPlannerBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowAssessmentBaselineCaller: true })).toBe(false);
    expect(
      authenticateServiceCaller(own("ai-api"), stage1, {
        allowProjectionReadCaller: true,
        allowLearnerStateEvidenceCaller: true,
        allowLearningBaselineCaller: true,
        allowPlannerBaselineCaller: true,
        allowAssessmentBaselineCaller: true,
      }),
    ).toBe(false);
  });

  it("only the literal `true` opts in, and the ai-api opt-in admits none of the other five ceiling callers", () => {
    const optIn = { allowAiPlatformReadCaller: true } as const;
    expect(authenticateServiceCaller(own("ai-api"), stage1, optIn)).toEqual({ type: "service", callerId: "ai-api" });
    expect(hasValidServiceAuth(own("ai-api"), stage1, optIn)).toEqual({ type: "service", callerId: "ai-api" });
    expect(requireServiceAuth(own("ai-api"), stage1, optIn)).toEqual({ type: "service", callerId: "ai-api" });

    for (const other of [
      "read-api",
      "platform-preparation",
      "platform-learning",
      "platform-planner",
      "platform-assessment",
    ] as const) {
      expect(authenticateServiceCaller(own(other), stage1, optIn), other).toBe(false);
    }

    expect(hasValidServiceAuth(own("ai-api"), stage1, { allowAiPlatformReadCaller: false })).toBe(false);
    const sneaky = { allowAiPlatformReadCaller: "true" } as unknown as { allowAiPlatformReadCaller: boolean };
    expect(authenticateServiceCaller(own("ai-api"), stage1, sneaky)).toBe(false);
    expect(authenticateServiceCaller(own("ai-api"), stage1, { allowAiPlatformReadCaller: 1 as unknown as boolean })).toBe(false);
    expect(forbidden(() => requireServiceAuth(own("ai-api"), stage1, sneaky)).statusCode).toBe(403);
  });

  it("the opt-in never weakens authentication: crossed, wrong or missing credentials are still refused", () => {
    const optIn = { allowAiPlatformReadCaller: true } as const;
    const refusals: IncomingHttpHeaders[] = [
      createServiceAuthHeaders({ callerId: "ai-api", credential: CRED.core }),
      createServiceAuthHeaders({ callerId: "ai-api", credential: "synthetic-wrong" }),
      { [SERVICE_CALLER_HEADER]: "ai-api" },
      {},
    ];
    for (const headers of refusals) {
      expect(hasValidServiceAuth(ctx(headers), stage1, optIn)).toBe(false);
      expect(forbidden(() => requireServiceAuth(ctx(headers), stage1, optIn)).statusCode).toBe(403);
    }
  });

  it("does not disturb other workloads or the other opt-ins, and Stage 0 / unavailable behaviour stays unchanged", () => {
    expect(authenticateServiceCaller(own("core"), stage1)).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("ai-api-ext"), stage1)).toEqual({ type: "service", callerId: "ai-api-ext" });
    expect(authenticateServiceCaller(own("core"), stage1, { allowAiPlatformReadCaller: true })).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowProjectionReadCaller: true })).toEqual({ type: "service", callerId: "read-api" });
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearnerStateEvidenceCaller: true })).toEqual({
      type: "service",
      callerId: "platform-preparation",
    });
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearningBaselineCaller: true })).toEqual({
      type: "service",
      callerId: "platform-learning",
    });
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowPlannerBaselineCaller: true })).toEqual({
      type: "service",
      callerId: "platform-planner",
    });
    expect(authenticateServiceCaller(own("platform-assessment"), stage1, { allowAssessmentBaselineCaller: true })).toEqual({
      type: "service",
      callerId: "platform-assessment",
    });

    const stage0Headers = ctx({ [SERVICE_AUTH_HEADER]: LEGACY, [SERVICE_CALLER_HEADER]: "ai-api" });
    expect(authenticateServiceCaller(stage0Headers, stage0)).toEqual({ type: "service", callerId: "stage0-legacy" });
    expect(authenticateServiceCaller(stage0Headers, stage0, { allowAiPlatformReadCaller: true })).toEqual({
      type: "service",
      callerId: "stage0-legacy",
    });

    expect(() => requireServiceAuth(own("ai-api"), unavailable)).toThrow(/not configured/i);
    expect(() => requireServiceAuth(own("ai-api"), unavailable, { allowAiPlatformReadCaller: true })).toThrow(/not configured/i);
  });
});
