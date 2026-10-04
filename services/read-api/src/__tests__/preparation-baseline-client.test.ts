/**
 * W4-D — the Read API's Preparation migrated-baseline client, exercised over REAL `fetch` networking against a loopback
 * `node:http` owner (no Spring, no provider, no mocked fetch). The owner's envelopes mirror the real Spring shapes: the
 * success body and the two typed failures are taken from the SAME language-neutral golden file the Java suite reads.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
  MIGRATED_BASELINE_PREPARATION_PATH,
  SOURCE_CALLER_ID,
  SourceClientUsageError,
  createMigratedBaselineClient,
  type MigratedBaselineClientOptions,
  type MigratedBaselineObservation,
  type MigratedBaselineResolution,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const here = dirname(fileURLToPath(import.meta.url));
const GOLDEN = resolve(here, "../../../../contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json");

interface GoldenVector {
  name: string;
  request: { userId: string };
  response?: { userId: string; preparationId: string; origin: string };
  failure?: { code: string; category: string };
}
const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as { vectors: GoldenVector[] };
const SUCCESS_VECTOR = golden.vectors.find((v) => v.response)!;
const NO_BASELINE_VECTOR = golden.vectors.find((v) => v.failure?.code === "NO_MIGRATED_BASELINE_PREPARATION")!;
const INTEGRITY_VECTOR = golden.vectors.find((v) => v.failure?.code === "MIGRATION_BASELINE_INTEGRITY_VIOLATION")!;

const USER = SUCCESS_VECTOR.request.userId;
const PREP = SUCCESS_VECTOR.response!.preparationId;
const OTHER_USER = "00000000-0000-4000-8000-0000000e0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4d-preparation-pair-credential-0001";

/** The owner's real error envelope (Spring `ApiError`). */
const apiError = (code: string, category: string) => ({ code, category, message: "owner message", requestId: "req-1", timestamp: "2026-01-01T00:00:00Z" });
const typedNotFound = () => apiError(NO_BASELINE_VECTOR.failure!.code, NO_BASELINE_VECTOR.failure!.category);
const typedConflict = () => apiError(INTEGRITY_VECTOR.failure!.code, INTEGRITY_VECTOR.failure!.category);
const okBody = () => ({ userId: USER, preparationId: PREP, origin: "migration_baseline" });

const noDelay = () => Promise.resolve();

/** Simulates a connection failure: the owner resets the socket without answering. */
const reset: Handler = (req) => {
  req.socket.destroy();
};

let owner: TestOwner | undefined;
const extraOwners: TestOwner[] = [];

afterEach(async () => {
  await owner?.close();
  owner = undefined;
  for (const o of extraOwners.splice(0)) await o.close();
});

async function setup(handler: Handler, overrides: Partial<MigratedBaselineClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createMigratedBaselineClient({
    baseUrl: owner.baseUrl,
    credential: SECRET,
    timeoutMs: 2000,
    maxAttempts: 3,
    delay: noDelay,
    ...overrides,
  });
  return { client, owner };
}

const outcomeOf = (r: MigratedBaselineResolution) => r.outcome;

describe("W4-D — success", () => {
  it("T1 a valid owner answer is a SUCCESS carrying exactly the stated identity", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 200, okBody()));
    const r = await client.resolveMigratedBaseline(USER);
    expect(r).toEqual({ outcome: "SUCCESS", userId: USER, preparationId: PREP, origin: "migration_baseline" });
    expect(o.requests).toHaveLength(1);
  });

  it("T18 sends exactly one GET to the accepted route with the userId as the only query parameter and no body", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER);
    const [req] = o.requests;
    expect(MIGRATED_BASELINE_PREPARATION_PATH).toBe("/v1/internal/preparation/migrated-baseline");
    expect(req.method).toBe("GET");
    expect(req.path).toBe(MIGRATED_BASELINE_PREPARATION_PATH);
    expect([...req.query.keys()]).toEqual(["userId"]);
    expect(req.query.get("userId")).toBe(USER);
    expect(req.body).toBe("");
  });

  it("keeps a base URL path prefix and tolerates a trailing slash", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 200, okBody()));
    const prefixed = createMigratedBaselineClient({ baseUrl: `${o.baseUrl}/gateway/`, credential: SECRET, timeoutMs: 2000, maxAttempts: 1 });
    await prefixed.resolveMigratedBaseline(USER);
    expect(o.requests[0].path).toBe(`/gateway${MIGRATED_BASELINE_PREPARATION_PATH}`);
    expect(client).toBeDefined();
  });

  it("canonicalises the learner id: an upper-case UUID is sent in canonical lower-case and matches its echo", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 200, okBody()));
    const r = await client.resolveMigratedBaseline(USER.toUpperCase());
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(r).toMatchObject({ outcome: "SUCCESS", userId: USER });
  });

  it("is a tolerant reader: an unknown additional field is ignored and never copied into the result", async () => {
    const { client } = await setup((_req, res) => json(res, 200, { ...okBody(), futureAdditiveField: "x" }));
    const r = await client.resolveMigratedBaseline(USER);
    expect(r).toEqual({ outcome: "SUCCESS", userId: USER, preparationId: PREP, origin: "migration_baseline" });
    expect(Object.keys(r).sort()).toEqual(["origin", "outcome", "preparationId", "userId"]);
  });

  it("a non-UUID learner id is a caller bug: it throws and sends nothing", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 200, okBody()));
    for (const bad of ["", "not-a-uuid", `${USER}${USER}`, "00000000-0000-4000-8000-0000000e000"]) {
      await expect(client.resolveMigratedBaseline(bad), bad).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

describe("W4-D — the owner's typed vocabulary", () => {
  it("T2 a typed 404 (NO_MIGRATED_BASELINE_PREPARATION) is NO_BASELINE — terminal, one request", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 404, typedNotFound()));
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "NO_BASELINE" });
    expect(o.requests).toHaveLength(1);
  });

  it("T3 a typed 409 (MIGRATION_BASELINE_INTEGRITY_VIOLATION) is INTEGRITY_VIOLATION — terminal, never NO_BASELINE", async () => {
    const { client, owner: o } = await setup((_req, res) => json(res, 409, typedConflict()));
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "INTEGRITY_VIOLATION" });
    expect(o.requests).toHaveLength(1);
  });

  it("T4 a GENERIC 404 never becomes NO_BASELINE (wrong base URL, wrong path, route absent)", async () => {
    const generic: Array<[string, Handler]> = [
      ["spring NOT_FOUND envelope", (_r, res) => json(res, 404, apiError("NOT_FOUND", "NOT_FOUND"))],
      ["empty body", (_r, res) => raw(res, 404, "")],
      ["html body", (_r, res) => raw(res, 404, "<html>404</html>", "text/html")],
      ["typed code under the wrong category", (_r, res) => json(res, 404, apiError("NO_MIGRATED_BASELINE_PREPARATION", "CONFLICT"))],
      ["the INTEGRITY code on a 404", (_r, res) => json(res, 404, typedConflict())],
      ["the typed code only in the message", (_r, res) => json(res, 404, { message: "NO_MIGRATED_BASELINE_PREPARATION" })],
    ];
    for (const [name, handler] of generic) {
      const { client } = await setup(handler);
      const r = await client.resolveMigratedBaseline(USER);
      expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_not_found" });
      await owner!.close();
      owner = undefined;
    }
  });

  it("an untyped or mismatched 409 never becomes INTEGRITY_VIOLATION or NO_BASELINE", async () => {
    const cases: Array<[string, Handler]> = [
      ["plain CONFLICT", (_r, res) => json(res, 409, apiError("CONFLICT", "CONFLICT"))],
      ["the NO_BASELINE code on a 409", (_r, res) => json(res, 409, typedNotFound())],
      ["empty", (_r, res) => raw(res, 409, "")],
    ];
    for (const [name, handler] of cases) {
      const { client } = await setup(handler);
      expect(await client.resolveMigratedBaseline(USER), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_conflict" });
      await owner!.close();
      owner = undefined;
    }
  });
});

describe("W4-D — auth and other definitive statuses", () => {
  it.each([401, 403] as const)("T5/T6 %i is AUTH_CONFIG_FAILURE and is not retried", async (status) => {
    const { client, owner: o } = await setup((_r, res) => json(res, status, apiError(status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", status === 401 ? "UNAUTHORIZED" : "FORBIDDEN")), { maxAttempts: 5 });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "AUTH_CONFIG_FAILURE", status });
    expect(o.requests).toHaveLength(1);
  });

  it.each([400, 405, 415, 422, 429, 501])("T7 an unexpected %i is INVALID_RESPONSE (unexpected_status) and is not retried", async (status) => {
    const { client, owner: o } = await setup((_r, res) => json(res, status, apiError("BAD_REQUEST", "BAD_REQUEST")), { maxAttempts: 5 });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
    expect(o.requests).toHaveLength(1);
  });

  it("T17 no definitive owner answer is repeated: 400/401/403/404/409 each cost exactly one request", async () => {
    for (const [status, body] of [
      [400, apiError("BAD_REQUEST", "BAD_REQUEST")],
      [401, apiError("UNAUTHORIZED", "UNAUTHORIZED")],
      [403, apiError("FORBIDDEN", "FORBIDDEN")],
      [404, typedNotFound()],
      [404, apiError("NOT_FOUND", "NOT_FOUND")],
      [409, typedConflict()],
    ] as const) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, body), { maxAttempts: 4 });
      await client.resolveMigratedBaseline(USER);
      expect(o.requests, `status ${status}`).toHaveLength(1);
      await o.close();
      owner = undefined;
    }
  });

  it("never follows a redirect: the workload credential must not travel to another host", async () => {
    const elsewhere = await startTestOwner((_r, res) => json(res, 200, okBody()));
    extraOwners.push(elsewhere);
    const { client, owner: o } = await setup((_r, res) => {
      res.writeHead(302, { location: `${elsewhere.baseUrl}${MIGRATED_BASELINE_PREPARATION_PATH}?userId=${USER}` });
      res.end();
    });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
    expect(o.requests).toHaveLength(1);
    expect(elsewhere.requests).toHaveLength(0);
  });
});

describe("W4-D — an untrustworthy 200 is never repaired", () => {
  it("T8 malformed JSON, an empty body, invalid UTF-8 and an oversized body are INVALID_RESPONSE (malformed_body)", async () => {
    const bodies: Array<[string, (res: Parameters<Handler>[1]) => void]> = [
      ["malformed json", (res) => raw(res, 200, "{not json")],
      ["empty", (res) => raw(res, 200, "")],
      ["invalid utf-8", (res) => raw(res, 200, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]))],
      ["over the byte cap", (res) => raw(res, 200, JSON.stringify({ ...okBody(), pad: "a".repeat(80 * 1024) }))],
    ];
    for (const [name, send] of bodies) {
      const { client } = await setup((_r, res) => send(res));
      expect(await client.resolveMigratedBaseline(USER), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
      await owner!.close();
      owner = undefined;
    }
  });

  it("T9 a payload that is not the contract's response is INVALID_RESPONSE (invalid_payload)", async () => {
    const payloads: unknown[] = [{}, [], [okBody()], null, "x", 7, { userId: USER }, { userId: USER, preparationId: PREP }, { preparationId: PREP, origin: "migration_baseline" }, { userId: USER, origin: "migration_baseline" }];
    for (const payload of payloads) {
      const { client } = await setup((_r, res) => json(res, 200, payload));
      expect(await client.resolveMigratedBaseline(USER), JSON.stringify(payload)).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
      await owner!.close();
      owner = undefined;
    }
  });

  it("T10 a valid response about a DIFFERENT learner is INVALID_RESPONSE (user_echo_mismatch)", async () => {
    const { client } = await setup((_r, res) => json(res, 200, { ...okBody(), userId: OTHER_USER }));
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" });
  });

  it("T11 origin user_created (or any other / missing origin) is INVALID_RESPONSE", async () => {
    for (const origin of ["user_created", "MIGRATION_BASELINE", "", null, undefined, 1]) {
      const { client } = await setup((_r, res) => json(res, 200, { ...okBody(), origin }));
      expect(await client.resolveMigratedBaseline(USER), String(origin)).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
      await owner!.close();
      owner = undefined;
    }
  });

  it("T12 an invalid or joined preparationId is INVALID_RESPONSE", async () => {
    for (const preparationId of ["not-a-uuid", `${PREP}${PREP}`, "", null, 5, "00000000-0000-4000-8000-0000000f000"]) {
      const { client } = await setup((_r, res) => json(res, 200, { ...okBody(), preparationId }));
      expect(await client.resolveMigratedBaseline(USER), String(preparationId)).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
      await owner!.close();
      owner = undefined;
    }
  });

  it("a 2xx other than 200 is not a success", async () => {
    for (const status of [201, 202, 204, 206]) {
      const { client } = await setup((_r, res) => json(res, status, okBody()));
      expect(outcomeOf(await client.resolveMigratedBaseline(USER)), String(status)).toBe("INVALID_RESPONSE");
      await owner!.close();
      owner = undefined;
    }
  });
});

describe("W4-D — timeout and bounded retry", () => {
  it("T13 a network failure is retried within the bound, then UNAVAILABLE (network)", async () => {
    const { client, owner: o } = await setup(reset, { maxAttempts: 3 });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "network", attempts: 3 });
    expect(o.requests).toHaveLength(3);
  });

  it("T13b a network failure followed by an answer succeeds", async () => {
    const { client, owner: o } = await setup((req, res, nth) => {
      if (nth === 1) req.socket.destroy();
      else json(res, 200, okBody());
    }, { maxAttempts: 3 });
    expect(outcomeOf(await client.resolveMigratedBaseline(USER))).toBe("SUCCESS");
    expect(o.requests).toHaveLength(2);
  });

  it("T14 an owner that never answers hits the deadline each attempt, then UNAVAILABLE (timeout)", async () => {
    const { client, owner: o } = await setup(() => undefined, { timeoutMs: 40, maxAttempts: 2 });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "timeout", attempts: 2 });
    expect(o.requests).toHaveLength(2);
  });

  it("a stalled body is also bounded by the deadline", async () => {
    const { client } = await setup((_r, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write('{"userId":');
    }, { timeoutMs: 40, maxAttempts: 1 });
    expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "timeout", attempts: 1 });
  });

  it("T15 a transient 500 followed by a valid answer succeeds after the bounded retry", async () => {
    const seen: MigratedBaselineObservation[] = [];
    const { client, owner: o } = await setup((_r, res, nth) => (nth === 1 ? json(res, 500, apiError("INTERNAL_ERROR", "INTERNAL")) : json(res, 200, okBody())), {
      observer: (e) => seen.push(e),
    });
    expect(outcomeOf(await client.resolveMigratedBaseline(USER))).toBe("SUCCESS");
    expect(o.requests).toHaveLength(2);
    expect(seen).toEqual([{ owner: "preparation", operation: "migrated_baseline_resolution", outcome: "success", attempts: 2 }]);
  });

  it.each([500, 502, 503, 504])("T16 a persistent %i is UNAVAILABLE after EXACTLY the configured attempts", async (status) => {
    for (const maxAttempts of [1, 2, 4]) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, apiError("INTERNAL_ERROR", "INTERNAL")), { maxAttempts });
      expect(await client.resolveMigratedBaseline(USER)).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: maxAttempts });
      expect(o.requests, `maxAttempts=${maxAttempts}`).toHaveLength(maxAttempts);
      await o.close();
      owner = undefined;
    }
  });

  it("the retry delay is injected, called once before each retry and never before the first attempt", async () => {
    const retries: number[] = [];
    const { client } = await setup((_r, res) => json(res, 503, apiError("UNAVAILABLE", "UNAVAILABLE")), {
      maxAttempts: 4,
      delay: (retry) => {
        retries.push(retry);
        return Promise.resolve();
      },
    });
    await client.resolveMigratedBaseline(USER);
    expect(retries).toEqual([1, 2, 3]);
  });

  it("a persistent failure never leaks the owner's raw body", async () => {
    const { client } = await setup((_r, res) => json(res, 500, { secretDiagnostic: "do-not-leak-0xBEEF", ...apiError("INTERNAL_ERROR", "INTERNAL") }));
    expect(JSON.stringify(await client.resolveMigratedBaseline(USER))).not.toContain("do-not-leak-0xBEEF");
  });
});

describe("W4-D — workload identity and headers", () => {
  it("T19/T20 sends the fixed caller read-api and exactly the destination credential", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER);
    expect(SOURCE_CALLER_ID).toBe("read-api");
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
  });

  it("T21 sends NO end-user identity: no Authorization, cookie, x-user-id or forwarding header — and no other custom header", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER, { requestId: "req-1", correlationId: "corr-1" });
    const names = Object.keys(o.requests[0].headers);
    for (const forbidden of ["authorization", "cookie", "x-user-id", "x-userid", "x-supabase-auth", "apikey", "x-forwarded-for", "x-forwarded-user", "proxy-authorization"]) {
      expect(names, forbidden).not.toContain(forbidden);
    }
    const custom = names.filter((n) => n.startsWith("x-")).sort();
    expect(custom).toEqual(["x-correlation-id", "x-request-id", "x-service-auth", "x-service-caller"]);
  });

  it("T22 forwards the supplied lineage context and ONLY valid values", async () => {
    const traceparent = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER, { requestId: "req-1", correlationId: "corr-1", causationId: "cause-1", traceparent, tracestate: "vendor=opaque" });
    const h = o.requests[0].headers;
    expect(h["x-request-id"]).toBe("req-1");
    expect(h["x-correlation-id"]).toBe("corr-1");
    expect(h["x-causation-id"]).toBe("cause-1");
    expect(h.traceparent).toBe(traceparent);
    expect(h.tracestate).toBe("vendor=opaque");
  });

  it("drops an unsafe request id / malformed traceparent, drops tracestate without a valid traceparent, and synthesises nothing", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER, { requestId: "bad id with spaces!", correlationId: "x".repeat(65), traceparent: "garbage", tracestate: "vendor=opaque" });
    await client.resolveMigratedBaseline(USER);
    for (const req of o.requests) {
      for (const name of ["x-request-id", "x-correlation-id", "x-causation-id", "traceparent", "tracestate"]) {
        expect(req.headers[name], name).toBeUndefined();
      }
    }
  });

  it("a caller-supplied header can never override the workload identity", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline(USER, { requestId: "req-1" });
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
  });
});

describe("W4-D — credential sanitisation", () => {
  it("T23 the credential never appears in a result, an observation or an error — even when the owner reflects it", async () => {
    const seen: MigratedBaselineObservation[] = [];
    const reflect: Handler = (req, res) => json(res, 500, { reflected: req.headers["x-service-auth"], ...apiError("INTERNAL_ERROR", "INTERNAL") });
    const cases: Handler[] = [
      reflect,
      (req, res) => json(res, 403, { reflected: req.headers["x-service-auth"] }),
      (req, res) => json(res, 400, { reflected: req.headers["x-service-auth"] }),
      reset,
      (req, res) => json(res, 404, { reflected: req.headers["x-service-auth"] }),
    ];
    const outputs: string[] = [];
    for (const handler of cases) {
      const { client } = await setup(handler, { maxAttempts: 2, observer: (e) => seen.push(e) });
      outputs.push(JSON.stringify(await client.resolveMigratedBaseline(USER)));
      await owner!.close();
      owner = undefined;
    }
    outputs.push(JSON.stringify(seen));
    for (const text of outputs) expect(text).not.toContain(SECRET);

    let thrown = "";
    try {
      createMigratedBaselineClient({ baseUrl: "http://127.0.0.1:1", credential: "", timeoutMs: 10, maxAttempts: 1 });
    } catch (e) {
      thrown = `${(e as Error).name}: ${(e as Error).message}`;
    }
    expect(thrown).not.toBe("");
    expect(thrown).not.toContain(SECRET);

    let usage = "";
    const { client } = await setup((_r, res) => json(res, 200, okBody()));
    await client.resolveMigratedBaseline("not-a-uuid").catch((e: Error) => {
      usage = e.message;
    });
    expect(usage).not.toContain(SECRET);
  });
});

describe("W4-D — observation is bounded", () => {
  it("every outcome maps to one bounded label; the observation carries no learner id, preparation id, query or credential", async () => {
    const plan: Array<[Handler, string]> = [
      [(_r, res) => json(res, 200, okBody()), "success"],
      [(_r, res) => json(res, 404, typedNotFound()), "no_baseline"],
      [(_r, res) => json(res, 409, typedConflict()), "integrity"],
      [(_r, res) => json(res, 403, apiError("FORBIDDEN", "FORBIDDEN")), "auth"],
      [(_r, res) => json(res, 500, apiError("INTERNAL_ERROR", "INTERNAL")), "unavailable"],
      [(_r, res) => json(res, 404, apiError("NOT_FOUND", "NOT_FOUND")), "invalid_response"],
    ];
    const seen: MigratedBaselineObservation[] = [];
    for (const [handler, label] of plan) {
      const { client } = await setup(handler, { maxAttempts: 1, observer: (e) => seen.push(e) });
      await client.resolveMigratedBaseline(USER);
      expect(seen.at(-1)?.outcome, label).toBe(label);
      await owner!.close();
      owner = undefined;
    }
    for (const e of seen) {
      expect(Object.keys(e).sort()).toEqual(["attempts", "operation", "outcome", "owner"]);
      expect(e.owner).toBe("preparation");
      expect(e.operation).toBe("migrated_baseline_resolution");
    }
    const text = JSON.stringify(seen);
    for (const secret of [USER, PREP, SECRET, "userId"]) expect(text).not.toContain(secret);
  });

  it("an observer that throws never changes the outcome", async () => {
    const { client } = await setup((_r, res) => json(res, 200, okBody()), {
      observer: () => {
        throw new Error("observer exploded");
      },
    });
    expect(outcomeOf(await client.resolveMigratedBaseline(USER))).toBe("SUCCESS");
  });
});

describe("W4-D — construction fails closed", () => {
  const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 2 };

  it("rejects an invalid timeout, attempt bound, credential or base URL", () => {
    for (const timeoutMs of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createMigratedBaselineClient({ ...base, timeoutMs }), `timeout ${timeoutMs}`).toThrow(SourceClientUsageError);
    }
    for (const maxAttempts of [0, -2, 1.5, Number.NaN]) {
      expect(() => createMigratedBaselineClient({ ...base, maxAttempts }), `attempts ${maxAttempts}`).toThrow(SourceClientUsageError);
    }
    expect(() => createMigratedBaselineClient({ ...base, credential: "" })).toThrow();
    expect(() => createMigratedBaselineClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});
