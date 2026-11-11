/**
 * @fileoverview W3-N1 - the learner-state EVIDENCE caller ceiling and route helpers (`learner-state-evidence.ts`,
 * `service-auth.ts`). The Spring Preparation baseline migration (`platform-preparation`) holds an owner pair credential
 * ONLY for the owner's evidence route; every service-auth entry point refuses it unless the call site opts in, and the
 * evidence route serves nobody else. Synthetic callers and credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isLearnerStateEvidenceOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";
import {
  LEARNER_STATE_EVIDENCE_CALLER_ID,
  parseLearnerStateEvidenceQuery,
  requireLearnerStateEvidenceCaller,
} from "../learner-state-evidence.js";

const CRED = {
  "platform-preparation": "synthetic-w3n1-platform-credential",
  core: "synthetic-w3n1-core-credential",
  "read-api": "synthetic-w3n1-read-api-credential",
  "platform-preparation-ext": "synthetic-w3n1-lookalike-credential",
} as const;
const LEGACY = "synthetic-w3n1-legacy-universal-secret";
const NAME = "OWNER_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });

function ctx(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "w3n1-unit-request" } as RequestContext;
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

describe("W3-N1 - the learner-state-evidence-only caller set", () => {
  it("is exactly [platform-preparation], frozen, exact-match only, and the route's one allowlisted caller", () => {
    expect(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS).toEqual(["platform-preparation"]);
    expect(Object.isFrozen(LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS)).toBe(true);
    expect(LEARNER_STATE_EVIDENCE_CALLER_ID).toBe("platform-preparation");
    expect(isLearnerStateEvidenceOnlyCaller("platform-preparation")).toBe(true);
    for (const other of ["platform-preparation-ext", "Platform-Preparation", "platform", "core", "read-api"]) {
      expect(isLearnerStateEvidenceOnlyCaller(other), other).toBe(false);
    }
  });
});

describe("W3-N1 - the central ceiling", () => {
  it("every service-auth entry point refuses platform-preparation without the explicit opt-in", () => {
    expect(authenticateServiceCaller(own("platform-preparation"), stage1)).toBe(false);
    expect(hasValidServiceAuth(own("platform-preparation"), stage1)).toBe(false);
    const asPlatform = denialMessage(() => requireServiceAuth(own("platform-preparation"), stage1));
    const wrong = denialMessage(() => requireServiceAuth(ctx(createServiceAuthHeaders({ callerId: "core", credential: "nope" })), stage1));
    expect(asPlatform).toBe(wrong);
  });

  it("only the literal `true` opts in, and the evidence opt-in does not admit the projection caller", () => {
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowLearnerStateEvidenceCaller: true })).toEqual({
      type: "service",
      callerId: "platform-preparation",
    });
    expect(authenticateServiceCaller(own("read-api"), stage1, { allowLearnerStateEvidenceCaller: true })).toBe(false);
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, { allowProjectionReadCaller: true })).toBe(false);
    // a truthy non-boolean is not an opt-in
    const sneaky = { allowLearnerStateEvidenceCaller: "true" } as unknown as { allowLearnerStateEvidenceCaller: boolean };
    expect(authenticateServiceCaller(own("platform-preparation"), stage1, sneaky)).toBe(false);
  });

  it("does not disturb other workloads", () => {
    expect(authenticateServiceCaller(own("core"), stage1)).toEqual({ type: "service", callerId: "core" });
    expect(authenticateServiceCaller(own("platform-preparation-ext"), stage1)).toEqual({ type: "service", callerId: "platform-preparation-ext" });
  });
});

describe("W3-N1 - requireLearnerStateEvidenceCaller", () => {
  it("admits exactly platform-preparation", () => {
    expect(requireLearnerStateEvidenceCaller(own("platform-preparation"), stage1).callerId).toBe("platform-preparation");
  });

  it("denies every other workload, Stage 0 and anonymous with the generic credential message", () => {
    const generic = denialMessage(() => requireServiceAuth(ctx(), stage1));
    for (const c of ["core", "read-api", "platform-preparation-ext"] as const) {
      expect(denialMessage(() => requireLearnerStateEvidenceCaller(own(c), stage1)), c).toBe(generic);
    }
    const stage0Headers = ctx({ "x-service-auth": LEGACY, "x-service-caller": "platform-preparation" });
    expect(denialMessage(() => requireLearnerStateEvidenceCaller(stage0Headers, stage0))).toBe(generic);
    expect(denialMessage(() => requireLearnerStateEvidenceCaller(ctx(), stage1))).toBe(generic);
  });
});

describe("W3-N1 - parseLearnerStateEvidenceQuery", () => {
  it("defaults the limit to 500 and keeps a valid cursor", () => {
    expect(parseLearnerStateEvidenceQuery(undefined)).toEqual({ limit: 500 });
    expect(parseLearnerStateEvidenceQuery({ afterUserId: "00000000-0000-4000-8000-000000000001", limit: "7" })).toEqual({
      afterUserId: "00000000-0000-4000-8000-000000000001",
      limit: 7,
    });
  });

  it.each([{ afterUserId: "x" }, { limit: "0" }, { limit: "501" }, { limit: "-1" }, { limit: "1e2" }, { userId: "00000000-0000-4000-8000-000000000001" }])(
    "rejects %o with 400",
    (query) => {
      try {
        parseLearnerStateEvidenceQuery(query as unknown as Record<string, string>);
        throw new Error("expected a 400");
      } catch (e) {
        expect(e).toBeInstanceOf(ServiceError);
        expect((e as ServiceError).statusCode).toBe(400);
      }
    },
  );
});
