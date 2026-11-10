/**
 * W4-F — the shared source HTTP helper's per-client response bound. The DEFAULT is the W4-D 64 KiB and never changes (so the
 * Preparation client keeps its tight cap); a client whose contract-valid answer can be larger raises ITS OWN bound in code,
 * within a hard ceiling — "raise the cap" can never become "no cap". Real `fetch` over a loopback owner.
 */

import { afterEach, describe, expect, it } from "vitest";

import {
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  MAX_SOURCE_RESPONSE_BYTES,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  SourceClientUsageError,
  createSourceHttpClient,
  type SourceHttpClientOptions,
} from "../index.js";
import { raw, startTestOwner, type TestOwner } from "./source-test-server.js";

const SECRET = "synthetic-w4f-helper-credential";

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

/** A valid JSON document of EXACTLY `size` bytes. */
function jsonOfSize(size: number): string {
  const overhead = Buffer.byteLength(JSON.stringify({ p: "" }));
  return JSON.stringify({ p: "x".repeat(size - overhead) });
}

async function clientFor(body: string, extra: Partial<SourceHttpClientOptions> = {}) {
  owner = await startTestOwner((_r, res) => raw(res, 200, body));
  return createSourceHttpClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 1, ...extra });
}

describe("W4-F helper — the default response bound is UNCHANGED", () => {
  it("is still exactly 64 KiB, with a hard ceiling of 1 MiB above any per-client bound", () => {
    expect(MAX_SOURCE_RESPONSE_BYTES).toBe(64 * 1024);
    expect(MAX_SOURCE_RESPONSE_BYTES_CEILING).toBe(1024 * 1024);
    expect(MAX_SOURCE_RESPONSE_BYTES).toBeLessThan(MAX_SOURCE_RESPONSE_BYTES_CEILING);
  });

  it("without the option, exactly 64 KiB is read and one byte more is TOO_LARGE", async () => {
    const atCap = await clientFor(jsonOfSize(MAX_SOURCE_RESPONSE_BYTES));
    const ok = await atCap.getJson({ path: "/x" });
    expect(ok.kind === "response" && ok.body.state).toBe("json");
    await owner!.close();
    owner = undefined;

    const overCap = await clientFor(jsonOfSize(MAX_SOURCE_RESPONSE_BYTES + 1));
    const over = await overCap.getJson({ path: "/x" });
    expect(over.kind === "response" && over.body.state).toBe("too_large");
  });
});

describe("W4-F helper — a per-client response bound", () => {
  it("is honoured at its exact boundary: a body of exactly the bound is read, one byte more is TOO_LARGE", async () => {
    const bound = 150_000;
    const exact = await clientFor(jsonOfSize(bound), { maxResponseBytes: bound });
    const ok = await exact.getJson({ path: "/x" });
    expect(ok.kind === "response" && ok.body.state).toBe("json");
    await owner!.close();
    owner = undefined;

    const over = await clientFor(jsonOfSize(bound + 1), { maxResponseBytes: bound });
    const r = await over.getJson({ path: "/x" });
    expect(r.kind === "response" && r.body.state).toBe("too_large");
  });

  it("a SMALLER bound than the default is honoured too (it is a bound, not a floor)", async () => {
    const small = await clientFor(jsonOfSize(2_000), { maxResponseBytes: 1_000 });
    const r = await small.getJson({ path: "/x" });
    expect(r.kind === "response" && r.body.state).toBe("too_large");
  });

  it("accepts the ceiling itself and rejects anything above it, non-integers and non-positive values at CONSTRUCTION", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(() => createSourceHttpClient({ ...base, maxResponseBytes: MAX_SOURCE_RESPONSE_BYTES_CEILING })).not.toThrow();
    expect(() => createSourceHttpClient({ ...base, maxResponseBytes: 1 })).not.toThrow();
    for (const bad of [MAX_SOURCE_RESPONSE_BYTES_CEILING + 1, Number.MAX_SAFE_INTEGER, Number.POSITIVE_INFINITY, 0, -1, 1.5, Number.NaN]) {
      expect(() => createSourceHttpClient({ ...base, maxResponseBytes: bad }), String(bad)).toThrow(SourceClientUsageError);
    }
  });

  it("W4-L D7: the wider planner-snapshot ceiling (8 MiB) applies ONLY when selected explicitly; it is still a hard ceiling", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING).toBe(8 * 1024 * 1024);
    // without selecting it, anything above the 1 MiB ceiling is still refused
    expect(() => createSourceHttpClient({ ...base, maxResponseBytes: MAX_SOURCE_RESPONSE_BYTES_CEILING + 1 })).toThrow(SourceClientUsageError);
    expect(() => createSourceHttpClient({ ...base, maxResponseBytes: MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING, responseBoundCeiling: "default" })).toThrow(
      SourceClientUsageError,
    );
    // selected: up to and including 8 MiB, never above
    const planner = { ...base, responseBoundCeiling: "extended" as const };
    expect(() => createSourceHttpClient({ ...planner, maxResponseBytes: MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING })).not.toThrow();
    expect(() => createSourceHttpClient({ ...planner, maxResponseBytes: MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING + 1 })).toThrow(SourceClientUsageError);
    expect(() => createSourceHttpClient({ ...planner, maxResponseBytes: Number.POSITIVE_INFINITY })).toThrow(SourceClientUsageError);
  });
});
