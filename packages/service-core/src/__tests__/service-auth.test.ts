import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import type { RequestContext } from "../http-server.js";
import {
  SERVICE_AUTH_HEADER,
  SERVICE_CALLER_HEADER,
  authenticateServiceCaller,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  parseServiceCredentialRegistry,
  requireServiceAuth,
} from "../service-auth.js";

const CORE_PROGRESS = "synthetic-core-to-progress-credential";
const PLANNER_PROGRESS = "synthetic-planner-to-progress-credential";
const LEGACY_PROGRESS = "synthetic-legacy-progress-credential";

function requestContext(headers: IncomingHttpHeaders = {}): RequestContext {
  return {
    req: { headers } as IncomingMessage,
    requestId: "m9-5-unit-request",
  } as RequestContext;
}

function strictProgressPolicy() {
  return createServiceAuthPolicy({
    registryJson: JSON.stringify({
      core: CORE_PROGRESS,
      "planner-api": PLANNER_PROGRESS,
    }),
    legacySecret: LEGACY_PROGRESS,
    configName: "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
  });
}

describe("M9.5 Stage-1 service authentication", () => {
  it("rejects when neither a Stage-1 registry nor a legacy credential is configured", () => {
    const policy = createServiceAuthPolicy({
      registryJson: undefined,
      legacySecret: undefined,
      configName: "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
    });

    expect(() => requireServiceAuth(requestContext(), policy)).toThrow(/not configured/i);
  });

  it("returns an authenticated service principal for the correct caller/callee pair", () => {
    const principal = requireServiceAuth(
      requestContext({
        [SERVICE_CALLER_HEADER]: "core",
        [SERVICE_AUTH_HEADER]: CORE_PROGRESS,
      }),
      strictProgressPolicy(),
    );

    expect(principal).toEqual({ type: "service", callerId: "core" });
  });

  it.each([
    ["missing caller", { [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["blank caller", { [SERVICE_CALLER_HEADER]: " ", [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["malformed caller", { [SERVICE_CALLER_HEADER]: "Core API", [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["oversized caller", { [SERVICE_CALLER_HEADER]: `a${"b".repeat(64)}`, [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["unknown caller", { [SERVICE_CALLER_HEADER]: "unknown-api", [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["wrong secret", { [SERVICE_CALLER_HEADER]: "core", [SERVICE_AUTH_HEADER]: "synthetic-wrong" }],
    ["caller impersonation", { [SERVICE_CALLER_HEADER]: "planner-api", [SERVICE_AUTH_HEADER]: CORE_PROGRESS }],
    ["reverse caller impersonation", { [SERVICE_CALLER_HEADER]: "core", [SERVICE_AUTH_HEADER]: PLANNER_PROGRESS }],
  ])("fails closed for %s", (_caseName, headers) => {
    expect(authenticateServiceCaller(requestContext(headers), strictProgressPolicy())).toBe(false);
  });

  it("rejects multiple caller header values", () => {
    expect(
      authenticateServiceCaller(
        requestContext({
          [SERVICE_CALLER_HEADER]: ["core", "planner-api"],
          [SERVICE_AUTH_HEADER]: CORE_PROGRESS,
        }),
        strictProgressPolicy(),
      ),
    ).toBe(false);
  });

  it("does not accept the Stage-0 universal credential in strict Stage-1 mode", () => {
    const viaHeader = requestContext({
      [SERVICE_CALLER_HEADER]: "core",
      [SERVICE_AUTH_HEADER]: LEGACY_PROGRESS,
    });
    const viaAuthorization = requestContext({ authorization: `Bearer ${LEGACY_PROGRESS}` });

    expect(authenticateServiceCaller(viaHeader, strictProgressPolicy())).toBe(false);
    expect(authenticateServiceCaller(viaAuthorization, strictProgressPolicy())).toBe(false);
  });

  it("retains Authorization Bearer service-secret only in explicit Stage-0 compatibility mode", () => {
    const policy = createServiceAuthPolicy({
      registryJson: undefined,
      legacySecret: LEGACY_PROGRESS,
      configName: "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
    });

    expect(
      authenticateServiceCaller(
        requestContext({ authorization: `Bearer ${LEGACY_PROGRESS}` }),
        policy,
      ),
    ).toEqual({ type: "service", callerId: "stage0-legacy" });
  });

  it.each([
    ["malformed JSON", "{"],
    ["array", "[]"],
    ["empty registry", "{}"],
    ["empty caller", '{"":"credential"}'],
    ["empty secret", '{"core":""}'],
    ["duplicate logical caller", '{"core":"one","core":"two"}'],
    ["duplicate secret", '{"core":"same","planner-api":"same"}'],
    ["prototype-shaped caller", '{"__proto__":"credential"}'],
  ])("rejects %s configuration without exposing its value", (_caseName, registryJson) => {
    let error: unknown;
    try {
      parseServiceCredentialRegistry(registryJson, "PROGRESS_SERVICE_AUTH_CALLERS_JSON");
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("PROGRESS_SERVICE_AUTH_CALLERS_JSON");
    expect((error as Error).message).not.toContain(registryJson);
    expect((error as Error).message).not.toContain("credential");
  });

  it("returns an immutable null-prototype credential registry", () => {
    const registry = parseServiceCredentialRegistry(
      JSON.stringify({ core: CORE_PROGRESS }),
      "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
    );

    expect(Object.getPrototypeOf(registry)).toBeNull();
    expect(Object.isFrozen(registry)).toBe(true);
    expect(registry.core).toBe(CORE_PROGRESS);
  });

  it("overwrites conflicting generic headers with the configured caller identity and credential", () => {
    const headers = createServiceAuthHeaders(
      { callerId: "core", credential: CORE_PROGRESS },
      {
        "X-Service-Caller": "attacker-api",
        "X-Service-Auth": "attacker-credential",
        "x-request-id": "request-1",
      },
    );

    expect(headers).toEqual({
      [SERVICE_CALLER_HEADER]: "core",
      [SERVICE_AUTH_HEADER]: CORE_PROGRESS,
      "x-request-id": "request-1",
    });
  });

  it("never places a credential on the authenticated principal or in auth errors", () => {
    const principal = requireServiceAuth(
      requestContext({
        [SERVICE_CALLER_HEADER]: "core",
        [SERVICE_AUTH_HEADER]: CORE_PROGRESS,
      }),
      strictProgressPolicy(),
    );
    expect(JSON.stringify(principal)).not.toContain(CORE_PROGRESS);

    expect(() =>
      requireServiceAuth(
        requestContext({
          [SERVICE_CALLER_HEADER]: "core",
          [SERVICE_AUTH_HEADER]: "synthetic-provided-secret-that-must-not-leak",
        }),
        strictProgressPolicy(),
      ),
    ).toThrowError(
      expect.objectContaining({
        message: expect.not.stringContaining("synthetic-provided-secret-that-must-not-leak"),
      }),
    );
  });
});
