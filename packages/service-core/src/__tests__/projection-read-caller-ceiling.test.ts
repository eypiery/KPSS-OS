/**
 * @fileoverview W4-N D10 - the central projection-read-only caller ceiling in
 * `service-auth.ts`. A projection workload (exactly `read-api`) holds owner pair
 * credentials only so the owner's snapshot route(s) can authenticate it; every
 * service-auth entry point (requireServiceAuth, hasValidServiceAuth,
 * authenticateServiceCaller) refuses it unless the call site explicitly opts in.
 * Synthetic callers and credentials only.
 */

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { ServiceError } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";
import {
  PROJECTION_READ_ONLY_CALLER_IDS,
  SERVICE_AUTH_HEADER,
  SERVICE_CALLER_HEADER,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  hasValidServiceAuth,
  isProjectionReadOnlyCaller,
  requireServiceAuth,
  type ServiceAuthPolicy,
} from "../service-auth.js";

const CRED = {
  "read-api": "synthetic-d10-read-api-to-owner-credential",
  core: "synthetic-d10-core-to-owner-credential",
  "planner-api": "synthetic-d10-planner-to-owner-credential",
  "read-api-ext": "synthetic-d10-lookalike-to-owner-credential",
} as const;
const LEGACY = "synthetic-d10-legacy-universal-secret";
const NAME = "OWNER_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });
const unavailable: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: undefined, configName: NAME });

function requestContext(headers: IncomingHttpHeaders = {}): RequestContext {
  return { req: { headers } as IncomingMessage, requestId: "d10-unit-request" } as RequestContext;
}

const own = (callerId: keyof typeof CRED): RequestContext =>
  requestContext(createServiceAuthHeaders({ callerId, credential: CRED[callerId] }));

function forbidden(run: () => unknown): ServiceError {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(ServiceError);
    return e as ServiceError;
  }
  throw new Error("expected a 403 denial");
}

describe("W4-N D10 - the projection-read-only caller set", () => {
  it("is exactly [read-api], frozen, and matched by exact string only", () => {
    expect(PROJECTION_READ_ONLY_CALLER_IDS).toEqual(["read-api"]);
    expect(Object.isFrozen(PROJECTION_READ_ONLY_CALLER_IDS)).toBe(true);
    expect(isProjectionReadOnlyCaller("read-api")).toBe(true);
    for (const other of ["read-api-ext", "read-api2", "Read-Api", "read", "readapi", "core", "stage0-legacy", ""]) {
      expect(isProjectionReadOnlyCaller(other), other).toBe(false);
    }
  });
});

describe("W4-N D10 - deny by default (no opt-in)", () => {
  it("requireServiceAuth refuses a correctly authenticated read-api with the SAME 403 as an invalid credential", () => {
    const projection = forbidden(() => requireServiceAuth(own("read-api"), stage1));
    const invalid = forbidden(() =>
      requireServiceAuth(requestContext({ [SERVICE_CALLER_HEADER]: "core", [SERVICE_AUTH_HEADER]: "synthetic-wrong" }), stage1),
    );
    expect(projection.statusCode).toBe(403);
    expect(projection.code).toBe("FORBIDDEN");
    expect(projection.message).toBe("Invalid service authentication credential.");
    expect(projection.message).toBe(invalid.message);
    expect(projection.code).toBe(invalid.code);
    expect(projection.statusCode).toBe(invalid.statusCode);
    expect(projection.message).not.toMatch(/read-api|projection|snapshot|allow/i);
  });

  it("hasValidServiceAuth and authenticateServiceCaller report read-api as NOT authenticated", () => {
    expect(hasValidServiceAuth(own("read-api"), stage1)).toBe(false);
    expect(authenticateServiceCaller(own("read-api"), stage1)).toBe(false);
  });

  it("anything other than the literal true does not opt in", () => {
    expect(hasValidServiceAuth(own("read-api"), stage1, {})).toBe(false);
    expect(hasValidServiceAuth(own("read-api"), stage1, { allowProjectionReadCaller: false })).toBe(false);
    const truthyButNotTrue = { allowProjectionReadCaller: "true" } as unknown as { allowProjectionReadCaller: boolean };
    expect(hasValidServiceAuth(own("read-api"), stage1, truthyButNotTrue)).toBe(false);
    expect(forbidden(() => requireServiceAuth(own("read-api"), stage1, truthyButNotTrue)).statusCode).toBe(403);
  });
});

describe("W4-N D10 - allowed only with the explicit opt-in", () => {
  it("every entry point accepts read-api when the call site opts in", () => {
    const optIn = { allowProjectionReadCaller: true } as const;
    expect(requireServiceAuth(own("read-api"), stage1, optIn)).toEqual({ type: "service", callerId: "read-api" });
    expect(hasValidServiceAuth(own("read-api"), stage1, optIn)).toEqual({ type: "service", callerId: "read-api" });
    expect(authenticateServiceCaller(own("read-api"), stage1, optIn)).toEqual({ type: "service", callerId: "read-api" });
  });

  it("the opt-in never weakens authentication: crossed / wrong / missing credentials are still refused", () => {
    const optIn = { allowProjectionReadCaller: true } as const;
    const refusals: IncomingHttpHeaders[] = [
      createServiceAuthHeaders({ callerId: "read-api", credential: CRED.core }),
      createServiceAuthHeaders({ callerId: "read-api", credential: "synthetic-wrong" }),
      { [SERVICE_CALLER_HEADER]: "read-api" },
      {},
    ];
    for (const headers of refusals) {
      expect(hasValidServiceAuth(requestContext(headers), stage1, optIn)).toBe(false);
      expect(forbidden(() => requireServiceAuth(requestContext(headers), stage1, optIn)).statusCode).toBe(403);
    }
  });
});

describe("W4-N D10 - other callers are unaffected", () => {
  it("core, planner-api and the read-api lookalike authenticate exactly as before, with or without the opt-in", () => {
    for (const caller of ["core", "planner-api", "read-api-ext"] as const) {
      const expected = { type: "service", callerId: caller };
      expect(requireServiceAuth(own(caller), stage1)).toEqual(expected);
      expect(hasValidServiceAuth(own(caller), stage1)).toEqual(expected);
      expect(requireServiceAuth(own(caller), stage1, { allowProjectionReadCaller: true })).toEqual(expected);
    }
  });
});

describe("W4-N D10 - Stage-0 legacy and unavailable behaviour unchanged", () => {
  it("the Stage-0 universal secret still authenticates as stage0-legacy, even with a spoofed read-api caller header", () => {
    const attempts: IncomingHttpHeaders[] = [
      { [SERVICE_AUTH_HEADER]: LEGACY },
      { authorization: `Bearer ${LEGACY}` },
      { [SERVICE_AUTH_HEADER]: LEGACY, [SERVICE_CALLER_HEADER]: "read-api" },
    ];
    for (const headers of attempts) {
      expect(requireServiceAuth(requestContext(headers), stage0)).toEqual({ type: "service", callerId: "stage0-legacy" });
      expect(hasValidServiceAuth(requestContext(headers), stage0)).toEqual({ type: "service", callerId: "stage0-legacy" });
    }
  });

  it("Stage 0 still refuses a wrong secret, and an unconfigured policy keeps its distinct 'not configured' denial", () => {
    expect(hasValidServiceAuth(requestContext({ [SERVICE_AUTH_HEADER]: "synthetic-wrong" }), stage0)).toBe(false);
    expect(() => requireServiceAuth(own("read-api"), unavailable, { allowProjectionReadCaller: true })).toThrow(/not configured/i);
    expect(() => requireServiceAuth(own("read-api"), unavailable)).toThrow(/not configured/i);
  });
});
