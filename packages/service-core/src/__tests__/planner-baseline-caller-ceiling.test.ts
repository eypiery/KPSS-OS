/**
 * @fileoverview W8-B - the planner-baseline caller ceiling (`service-auth.ts`, WAVE8_EXECUTION_BRIEF T6). The Spring
 * Planner workload (`platform-planner`) holds a Planner pair credential ONLY for `planner.get-planner-baseline`; every
 * service-auth entry point refuses it unless the call site opts in with `allowPlannerBaselineCaller: true`, and that
 * opt-in admits nobody else. The three existing ceilings (projection-read-only, learner-state-evidence-only,
 * learning-baseline-only) are unchanged and their opt-ins do not admit `platform-planner`. Synthetic callers and
 * credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { PLANNER_BASELINE_CALLER_ID, ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
  LEARNING_BASELINE_ONLY_CALLER_IDS,
  PLANNER_BASELINE_ONLY_CALLER_IDS,
  PROJECTION_READ_ONLY_CALLER_IDS,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isLearningBaselineOnlyCaller,
  isPlannerBaselineOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";
import * as serviceCore from "../index.js";

const CRED = {
  "platform-planner": "synthetic-w8b-platform-planner-credential",
  "platform-learning": "synthetic-w8b-platform-learning-credential",
  "platform-preparation": "synthetic-w8b-platform-preparation-credential",
  "read-api": "synthetic-w8b-read-api-credential",
  core: "synthetic-w8b-core-credential",
  "platform-planner-ext": "synthetic-w8b-lookalike-credential",
} as const;
const LEGACY = "synthetic-w8b-legacy-universal-secret";
const NAME = "OWNER_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });

function ctx(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "w8b-unit-request" } as RequestContext;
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

describe("W8-B - the planner-baseline-only caller set", () => {
  it("is exactly [platform-planner] (= W8-C's PLANNER_BASELINE_CALLER_ID), frozen, exact-match only, exported from the package root", () => {
    expect(PLANNER_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-planner"]);
    expect(PLANNER_BASELINE_ONLY_CALLER_IDS).toEqual([PLANNER_BASELINE_CALLER_ID]);
    expect(Object.isFrozen(PLANNER_BASELINE_ONLY_CALLER_IDS)).toBe(true);
    expect(isPlannerBaselineOnlyCaller("platform-planner")).toBe(true);
    for (const other of ["platform-planner-ext", "Platform-Planner", "platform", "platform-learning", "platform-preparation", "read-api", "core", ""]) {
      expect(isPlannerBaselineOnlyCaller(other), other).toBe(false);
    }
    expect(serviceCore.PLANNER_BASELINE_ONLY_CALLER_IDS).toBe(PLANNER_BASELINE_ONLY_CALLER_IDS);
    expect(serviceCore.isPlannerBaselineOnlyCaller).toBe(isPlannerBaselineOnlyCaller);
  });

  it("the existing ceilings are unchanged and disjoint from it", () => {
    expect(PROJECTION_READ_ONLY_CALLER_IDS).toEqual(["read-api"]);
    expect(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS).toEqual(["platform-preparation"]);
    expect(LEARNING_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-learning"]);
    expect(isLearningBaselineOnlyCaller("platform-planner")).toBe(false);
    const all = [...PROJECTION_READ_ONLY_CALLER_IDS, ...LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS, ...LEARNING_BASELINE_ONLY_CALLER_IDS, ...PLANNER_BASELINE_ONLY_CALLER_IDS];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("W8-B - the central ceiling", () => {
  it("every service-auth entry point refuses platform-planner without the explicit opt-in, with the generic message", () => {
    expect(authenticateServiceCaller(own("platform-planner"), stage1)).toBe(false);
    expect(hasValidServiceAuth(own("platform-planner"), stage1)).toBe(false);
    const asPlanner = denialMessage(() => requireServiceAuth(own("platform-planner"), stage1));
    const wrong = denialMessage(() => requireServiceAuth(ctx(createServiceAuthHeaders({ callerId: "core", credential: "nope" })), stage1));
    expect(asPlanner).toBe(wrong);
  });

  it("the other three opt-ins (alone or together) do not admit platform-planner", () => {
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowProjectionReadCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowLearnerStateEvidenceCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowLearningBaselineCaller: true })).toBe(false);
    expect(
      authenticateServiceCaller(own("platform-planner"), stage1, { allowProjectionReadCaller: true, allowLearnerStateEvidenceCaller: true, allowLearningBaselineCaller: true }),
    ).toBe(false);
  });

  it("only the literal `true` opts in, and the planner opt-in admits none of the other ceiling callers", () => {
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowPlannerBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-planner" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowPlannerBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowPlannerBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowPlannerBaselineCaller: true })).toBe(false);
    const sneaky = { allowPlannerBaselineCaller: "true" } as unknown as { allowPlannerBaselineCaller: boolean };
    expect(authenticateServiceCaller(own("platform-planner"), stage1, sneaky)).toBe(false);
    expect(authenticateServiceCaller(own("platform-planner"), stage1, { allowPlannerBaselineCaller: 1 as unknown as boolean })).toBe(false);
  });

  it("does not disturb other workloads or the other opt-ins, and Stage 0 never yields a platform-planner principal", () => {
    expect(authenticateServiceCaller(own("core"), stage1)).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("platform-planner-ext"), stage1)).toEqual({ type: "service", callerId: "platform-planner-ext" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowProjectionReadCaller: true })).toEqual({ type: "service", callerId: "read-api" });
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearnerStateEvidenceCaller: true })).toEqual({ type: "service", callerId: "platform-preparation" });
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearningBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-learning" });
    const stage0Headers = ctx({ "x-service-auth": LEGACY, "x-service-caller": "platform-planner" });
    expect(authenticateServiceCaller(stage0Headers, stage0, { allowPlannerBaselineCaller: true })).toEqual({ type: "service", callerId: "stage0-legacy" });
  });
});
