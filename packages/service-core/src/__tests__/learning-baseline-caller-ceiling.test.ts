/**
 * @fileoverview W7-B - the learning-baseline caller ceiling (`service-auth.ts`, WAVE7_EXECUTION_BRIEF T6). The Spring
 * Learning workload (`platform-learning`) holds a Progress pair credential ONLY for `progress.get-learning-baseline`;
 * every service-auth entry point refuses it unless the call site opts in with `allowLearningBaselineCaller: true`, and
 * that opt-in admits nobody else. The two existing ceilings (projection-read-only, learner-state-evidence-only) are
 * unchanged. Synthetic callers and credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
  LEARNING_BASELINE_ONLY_CALLER_IDS,
  PROJECTION_READ_ONLY_CALLER_IDS,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isLearningBaselineOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";
import * as serviceCore from "../index.js";

const CRED = {
  "platform-learning": "synthetic-w7b-platform-learning-credential",
  "platform-preparation": "synthetic-w7b-platform-preparation-credential",
  "read-api": "synthetic-w7b-read-api-credential",
  core: "synthetic-w7b-core-credential",
  "platform-learning-ext": "synthetic-w7b-lookalike-credential",
} as const;
const LEGACY = "synthetic-w7b-legacy-universal-secret";
const NAME = "OWNER_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });

function ctx(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "w7b-unit-request" } as RequestContext;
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

describe("W7-B - the learning-baseline-only caller set", () => {
  it("is exactly [platform-learning], frozen, exact-match only, and exported from the package root", () => {
    expect(LEARNING_BASELINE_ONLY_CALLER_IDS).toEqual(["platform-learning"]);
    expect(Object.isFrozen(LEARNING_BASELINE_ONLY_CALLER_IDS)).toBe(true);
    expect(isLearningBaselineOnlyCaller("platform-learning")).toBe(true);
    for (const other of ["platform-learning-ext", "Platform-Learning", "platform", "platform-preparation", "read-api", "core", ""]) {
      expect(isLearningBaselineOnlyCaller(other), other).toBe(false);
    }
    expect(serviceCore.LEARNING_BASELINE_ONLY_CALLER_IDS).toBe(LEARNING_BASELINE_ONLY_CALLER_IDS);
    expect(serviceCore.isLearningBaselineOnlyCaller).toBe(isLearningBaselineOnlyCaller);
  });

  it("the existing ceilings are unchanged and disjoint from it", () => {
    expect(PROJECTION_READ_ONLY_CALLER_IDS).toEqual(["read-api"]);
    expect(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS).toEqual(["platform-preparation"]);
    const all = [...PROJECTION_READ_ONLY_CALLER_IDS, ...LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS, ...LEARNING_BASELINE_ONLY_CALLER_IDS];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("W7-B - the central ceiling", () => {
  it("every service-auth entry point refuses platform-learning without the explicit opt-in, with the generic message", () => {
    expect(authenticateServiceCaller(own("platform-learning"), stage1)).toBe(false);
    expect(hasValidServiceAuth(own("platform-learning"), stage1)).toBe(false);
    const asLearning = denialMessage(() => requireServiceAuth(own("platform-learning"), stage1));
    const wrong = denialMessage(() => requireServiceAuth(ctx(createServiceAuthHeaders({ callerId: "core", credential: "nope" })), stage1));
    expect(asLearning).toBe(wrong);
  });

  it("the other two opt-ins do not admit platform-learning", () => {
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowProjectionReadCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearnerStateEvidenceCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowProjectionReadCaller: true, allowLearnerStateEvidenceCaller: true })).toBe(false);
  });

  it("only the literal `true` opts in, and the learning opt-in admits neither read-api nor platform-preparation", () => {
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearningBaselineCaller: true })).toEqual({ type: "service", callerId: "platform-learning" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowLearningBaselineCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearningBaselineCaller: true })).toBe(false);
    const sneaky = { allowLearningBaselineCaller: "true" } as unknown as { allowLearningBaselineCaller: boolean };
    expect(authenticateServiceCaller(own("platform-learning"), stage1, sneaky)).toBe(false);
    expect(authenticateServiceCaller(own("platform-learning"), stage1, { allowLearningBaselineCaller: 1 as unknown as boolean })).toBe(false);
  });

  it("does not disturb other workloads, and Stage 0 never yields a platform-learning principal", () => {
    expect(authenticateServiceCaller(own("core"), stage1)).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("platform-learning-ext"), stage1)).toEqual({ type: "service", callerId: "platform-learning-ext" });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowProjectionReadCaller: true })).toEqual({ type: "service", callerId: "read-api" });
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearnerStateEvidenceCaller: true })).toEqual({ type: "service", callerId: "platform-preparation" });
    const stage0Headers = ctx({ "x-service-auth": LEGACY, "x-service-caller": "platform-learning" });
    expect(authenticateServiceCaller(stage0Headers, stage0, { allowLearningBaselineCaller: true })).toEqual({ type: "service", callerId: "stage0-legacy" });
  });
});
