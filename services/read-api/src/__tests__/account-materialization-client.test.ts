/**
 * W4-H — the Read API's Account materialization-eligibility client, exercised over REAL `fetch` networking against a
 * loopback `node:http` owner (no Spring, no mocked fetch). Typed failures mirror the owner's real error envelope.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
  ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH,
  SourceClientUsageError,
  createMaterializationEligibilityClient,
  type MaterializationEligibilityClientOptions,
  type MaterializationEligibilityObservation,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const here = dirname(fileURLToPath(import.meta.url));
const GOLDEN = resolve(here, "../../../../contracts/conformance/account.get-materialization-eligibility.v1.golden.json");
const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as { vectors: Array<{ request?: { userId?: string }; response?: { userId: string } }> };
const USER = golden.vectors.find((v) => v.response)!.response!.userId.toLowerCase();
const OTHER_USER = "00000000-0000-4000-8000-0000000e0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4h-platform-pair-credential-0001";

const apiError = (code: string, category: string) => ({ code, category, message: "owner message", requestId: "req-1", timestamp: "2026-01-01T00:00:00Z" });
const typedConflict = () => apiError("MATERIALIZATION_NOT_ELIGIBLE", "CONFLICT");
const typedNotFound = () => apiError("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED", "NOT_FOUND");
const okBody = () => ({ userId: USER, eligible: true });
const noDelay = () => Promise.resolve();

/** Simulates a connection failure: the owner resets the socket without answering. */
const reset: Handler = (req) => {
  req.socket.destroy();
};

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

async function setup(handler: Handler, overrides: Partial<MaterializationEligibilityClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createMaterializationEligibilityClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** One case per fresh owner. */
async function resolveAgainst(handler: Handler, overrides: Partial<MaterializationEligibilityClientOptions> = {}) {
  const { client, owner: o } = await setup(handler, overrides);
  const result = await client.resolveMaterializationEligibility(USER);
  const count = o.requests.length;
  await o.close();
  owner = undefined;
  return { result, count };
}

describe("W4-H — ELIGIBLE", () => {
  it("a 200 echoing the requested learner is ELIGIBLE after exactly one GET carrying only the userId", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    expect(await client.resolveMaterializationEligibility(USER)).toEqual({ outcome: "ELIGIBLE", userId: USER });
    expect(o.requests).toHaveLength(1);
    const [req] = o.requests;
    expect(ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH).toBe("/v1/internal/account-lifecycle/materialization-eligibility");
    expect(req.method).toBe("GET");
    expect(req.path).toBe(ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH);
    expect([...req.query.keys()]).toEqual(["userId"]);
    expect(req.query.get("userId")).toBe(USER);
    expect(req.body).toBe("");
  });

  it("an upper-case learner id is sent canonically and matches its echo; unknown extra fields are ignored", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, { ...okBody(), future: "x" }));
    const r = await client.resolveMaterializationEligibility(USER.toUpperCase());
    expect(r).toEqual({ outcome: "ELIGIBLE", userId: USER });
    expect(o.requests[0].query.get("userId")).toBe(USER);
  });

  it("a non-UUID learner id is a caller bug: it throws and sends nothing", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    for (const bad of ["", "not-a-uuid", `${USER}${USER}`, "00000000-0000-4000-8000-0000000e000"]) {
      await expect(client.resolveMaterializationEligibility(bad), bad).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });

  it("a wrong-user echo is INVALID_RESPONSE", async () => {
    const { result, count } = await resolveAgainst((_r, res) => json(res, 200, { userId: OTHER_USER, eligible: true }));
    expect(result).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" });
    expect(count).toBe(1);
  });

  it("eligible !== true is INVALID_RESPONSE, never ELIGIBLE", async () => {
    for (const eligible of [false, "true", 1, null, undefined]) {
      const { result, count } = await resolveAgainst((_r, res) => json(res, 200, { userId: USER, eligible }));
      expect(result, String(eligible)).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
      expect(count).toBe(1);
    }
  });

  it("malformed, empty, invalid-UTF-8 and oversized JSON are INVALID_RESPONSE (malformed_body)", async () => {
    const bodies: Array<[string, Handler]> = [
      ["malformed", (_r, res) => raw(res, 200, "{not json")],
      ["empty", (_r, res) => raw(res, 200, "")],
      ["invalid utf-8", (_r, res) => raw(res, 200, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]))],
      ["oversized", (_r, res) => raw(res, 200, JSON.stringify({ ...okBody(), pad: "a".repeat(80 * 1024) }))],
    ];
    for (const [name, handler] of bodies) {
      const { result } = await resolveAgainst(handler);
      expect(result, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
    }
  });

  it("a payload that is not the contract's response is INVALID_RESPONSE", async () => {
    for (const payload of [{}, [], [okBody()], null, "x", 7, { userId: USER }, { eligible: true }, { userId: "nope", eligible: true }]) {
      const { result } = await resolveAgainst((_r, res) => json(res, 200, payload));
      expect(result, JSON.stringify(payload)).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
    }
  });

  it("a 2xx other than 200 is not ELIGIBLE", async () => {
    for (const status of [201, 202, 204, 206]) {
      const { result } = await resolveAgainst((_r, res) => json(res, status, okBody()));
      expect(result.outcome, String(status)).toBe("INVALID_RESPONSE");
    }
  });
});

describe("W4-H — the owner's typed vocabulary", () => {
  it("typed 409 (CONFLICT + MATERIALIZATION_NOT_ELIGIBLE) is NOT_ELIGIBLE with one request", async () => {
    const { result, count } = await resolveAgainst((_r, res) => json(res, 409, typedConflict()), { maxAttempts: 4 });
    expect(result).toEqual({ outcome: "NOT_ELIGIBLE" });
    expect(count).toBe(1);
  });

  it("typed 404 (NOT_FOUND + MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED) is NOT_ESTABLISHED with one request", async () => {
    const { result, count } = await resolveAgainst((_r, res) => json(res, 404, typedNotFound()), { maxAttempts: 4 });
    expect(result).toEqual({ outcome: "NOT_ESTABLISHED" });
    expect(count).toBe(1);
  });

  it("a generic / untyped / swapped 404 is INVALID_RESPONSE (untyped_not_found), one request each", async () => {
    const cases: Array<[string, Handler]> = [
      ["spring NOT_FOUND", (_r, res) => json(res, 404, apiError("NOT_FOUND", "NOT_FOUND"))],
      ["empty", (_r, res) => raw(res, 404, "")],
      ["html", (_r, res) => raw(res, 404, "<html>404</html>", "text/html")],
      ["typed code, wrong category", (_r, res) => json(res, 404, apiError("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED", "CONFLICT"))],
      ["the NOT_ELIGIBLE code on a 404", (_r, res) => json(res, 404, typedConflict())],
      ["the NOT_ELIGIBLE code with its own category on a 404", (_r, res) => json(res, 404, apiError("MATERIALIZATION_NOT_ELIGIBLE", "NOT_FOUND"))],
      ["code only in the message", (_r, res) => json(res, 404, { message: "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED" })],
    ];
    for (const [name, handler] of cases) {
      const { result, count } = await resolveAgainst(handler, { maxAttempts: 4 });
      expect(result, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_not_found" });
      expect(count, name).toBe(1);
    }
  });

  it("a generic / untyped / swapped 409 is INVALID_RESPONSE (untyped_conflict), one request each", async () => {
    const cases: Array<[string, Handler]> = [
      ["plain CONFLICT", (_r, res) => json(res, 409, apiError("CONFLICT", "CONFLICT"))],
      ["empty", (_r, res) => raw(res, 409, "")],
      ["the NOT_ESTABLISHED code on a 409", (_r, res) => json(res, 409, typedNotFound())],
      ["typed code, wrong category", (_r, res) => json(res, 409, apiError("MATERIALIZATION_NOT_ELIGIBLE", "NOT_FOUND"))],
    ];
    for (const [name, handler] of cases) {
      const { result, count } = await resolveAgainst(handler, { maxAttempts: 4 });
      expect(result, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_conflict" });
      expect(count, name).toBe(1);
    }
  });

  it("other statuses (including a redirect, never followed) are INVALID_RESPONSE, one request", async () => {
    for (const status of [400, 405, 415, 422, 429, 501]) {
      const { result, count } = await resolveAgainst((_r, res) => json(res, status, apiError("BAD_REQUEST", "BAD_REQUEST")), { maxAttempts: 5 });
      expect(result, String(status)).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
      expect(count).toBe(1);
    }
    const elsewhere = await startTestOwner((_r, res) => json(res, 200, okBody()));
    try {
      const { client, owner: o } = await setup((_r, res) => {
        res.writeHead(302, { location: `${elsewhere.baseUrl}${ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH}?userId=${USER}` });
        res.end();
      });
      expect(await client.resolveMaterializationEligibility(USER)).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
      expect(o.requests).toHaveLength(1);
      expect(elsewhere.requests).toHaveLength(0);
    } finally {
      await elsewhere.close();
    }
  });
});

describe("W4-H — auth, retry and unavailability", () => {
  it.each([401, 403] as const)("%i is AUTH_CONFIG_FAILURE with exactly one request", async (status) => {
    const { result, count } = await resolveAgainst((_r, res) => json(res, status, apiError("DENIED", "DENIED")), { maxAttempts: 5 });
    expect(result).toEqual({ outcome: "AUTH_CONFIG_FAILURE", status });
    expect(count).toBe(1);
  });

  it("a network failure is retried to the bound, then UNAVAILABLE (network)", async () => {
    const { client, owner: o } = await setup(reset, { maxAttempts: 3 });
    expect(await client.resolveMaterializationEligibility(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "network", attempts: 3 });
    expect(o.requests).toHaveLength(3);
  });

  it("an owner that never answers hits the deadline each attempt, then UNAVAILABLE (timeout)", async () => {
    const { client, owner: o } = await setup(() => undefined, { timeoutMs: 40, maxAttempts: 2 });
    expect(await client.resolveMaterializationEligibility(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "timeout", attempts: 2 });
    expect(o.requests).toHaveLength(2);
  });

  it.each([500, 502, 503, 504])("a persistent %i is UNAVAILABLE after EXACTLY the configured attempts", async (status) => {
    for (const maxAttempts of [1, 2, 4]) {
      const { result, count } = await resolveAgainst((_r, res) => json(res, status, apiError("INTERNAL_ERROR", "INTERNAL")), { maxAttempts });
      expect(result).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: maxAttempts });
      expect(count).toBe(maxAttempts);
    }
  });

  it("a transient 500 followed by a valid answer is ELIGIBLE after the bounded retry", async () => {
    const seen: MaterializationEligibilityObservation[] = [];
    const { client, owner: o } = await setup((_r, res, nth) => (nth === 1 ? json(res, 500, apiError("INTERNAL_ERROR", "INTERNAL")) : json(res, 200, okBody())), { observer: (e) => seen.push(e) });
    expect((await client.resolveMaterializationEligibility(USER)).outcome).toBe("ELIGIBLE");
    expect(o.requests).toHaveLength(2);
    expect(seen).toEqual([{ owner: "account", operation: "materialization_eligibility_resolution", outcome: "eligible", attempts: 2 }]);
  });

  it("UNAVAILABLE and NOT_ESTABLISHED are never ELIGIBLE", async () => {
    const down = await resolveAgainst((_r, res) => json(res, 503, apiError("X", "X")));
    const none = await resolveAgainst((_r, res) => json(res, 404, typedNotFound()));
    expect(down.result.outcome).toBe("UNAVAILABLE");
    expect(none.result.outcome).toBe("NOT_ESTABLISHED");
  });
});

describe("W4-H — stateless, no cache, bounded observation", () => {
  it("two consecutive calls for the same learner make two owner requests", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMaterializationEligibility(USER);
    await client.resolveMaterializationEligibility(USER);
    expect(o.requests).toHaveLength(2);
  });

  it("an owner answer is never remembered: eligible, then not eligible on the next call", async () => {
    const { client } = await setup((_r, res, nth) => (nth === 1 ? json(res, 200, okBody()) : json(res, 409, typedConflict())));
    expect((await client.resolveMaterializationEligibility(USER)).outcome).toBe("ELIGIBLE");
    expect((await client.resolveMaterializationEligibility(USER)).outcome).toBe("NOT_ELIGIBLE");
  });

  it("the observer receives bounded labels only — never the learner id, the secret or a body — and a throwing observer changes nothing", async () => {
    const seen: MaterializationEligibilityObservation[] = [];
    const { client } = await setup((_r, res) => json(res, 409, typedConflict()), { observer: (e) => seen.push(e) });
    await client.resolveMaterializationEligibility(USER);
    expect(seen).toEqual([{ owner: "account", operation: "materialization_eligibility_resolution", outcome: "not_eligible", attempts: 1 }]);
    const serialized = JSON.stringify(seen);
    expect(serialized).not.toContain(USER);
    expect(serialized).not.toContain(SECRET);
    expect(serialized).not.toContain("MATERIALIZATION");

    await owner!.close();
    const { client: loud } = await setup((_r, res) => json(res, 200, okBody()), {
      observer: () => {
        throw new Error("boom");
      },
    });
    expect(await loud.resolveMaterializationEligibility(USER)).toEqual({ outcome: "ELIGIBLE", userId: USER });
  });
});
