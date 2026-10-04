/**
 * W4-D — the Node RUNTIME guard of `preparation.getMigratedBaselinePreparation` v1
 * (`src/migrated-baseline-preparation.ts`), proven against the SAME language-neutral golden file the Java suite reads
 * (`contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json`). No schema, version or
 * contract semantic is touched here: the guard only has to agree with what the owner produces and the schema allows.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import {
  MIGRATED_BASELINE_PREPARATION_FAILURE_CATEGORIES,
  MIGRATED_BASELINE_PREPARATION_FAILURE_CODES,
  MIGRATED_BASELINE_PREPARATION_ORIGIN,
  isGetMigratedBaselinePreparationRequest,
  isGetMigratedBaselinePreparationResponse,
  isMigratedBaselinePreparationFailureCode,
  isPlatformApiError,
  migratedBaselineFailureOf,
} from "../migrated-baseline-preparation.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json");

interface Vector {
  name: string;
  request: unknown;
  response?: unknown;
  failure?: { code: string; category: string };
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Vector[];
  rejectedRequests: Array<{ name: string; request: unknown }>;
  rejectedResponses: Array<{ name: string; response: unknown }>;
}

let golden: Golden;
beforeAll(async () => {
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
});

const USER = "00000000-0000-4000-8000-0000000e0001";
const PREP = "00000000-0000-4000-8000-0000000f0001";

describe("W4-D — request guard", () => {
  it("accepts every golden request vector and rejects every golden rejected request", () => {
    expect(golden.vectors.length).toBeGreaterThan(0);
    expect(golden.rejectedRequests.length).toBeGreaterThan(0);
    for (const v of golden.vectors) expect(isGetMigratedBaselinePreparationRequest(v.request), v.name).toBe(true);
    for (const r of golden.rejectedRequests) expect(isGetMigratedBaselinePreparationRequest(r.request), r.name).toBe(false);
  });

  it("rejects non-objects, arrays and a non-UUID userId", () => {
    for (const bad of [null, undefined, "x", 1, [], [{ userId: USER }], { userId: "not-a-uuid" }, { userId: 7 }]) {
      expect(isGetMigratedBaselinePreparationRequest(bad)).toBe(false);
    }
  });
});

describe("W4-D — response guard", () => {
  it("accepts every golden success response and rejects every golden rejected response", () => {
    const successes = golden.vectors.filter((v) => v.response !== undefined);
    expect(successes.length).toBeGreaterThan(0);
    for (const v of successes) expect(isGetMigratedBaselinePreparationResponse(v.response), v.name).toBe(true);
    for (const r of golden.rejectedResponses) expect(isGetMigratedBaselinePreparationResponse(r.response), r.name).toBe(false);
  });

  it("origin is the single constant — a user_created Preparation is unrepresentable", () => {
    expect(MIGRATED_BASELINE_PREPARATION_ORIGIN).toBe("migration_baseline");
    expect(isGetMigratedBaselinePreparationResponse({ userId: USER, preparationId: PREP, origin: "user_created" })).toBe(false);
    expect(isGetMigratedBaselinePreparationResponse({ userId: USER, preparationId: PREP })).toBe(false);
  });

  it("tolerant reader: unknown additional fields are ignored, required fields are strict", () => {
    const ok = { userId: USER, preparationId: PREP, origin: "migration_baseline" };
    expect(isGetMigratedBaselinePreparationResponse({ ...ok, futureAdditiveField: 1 })).toBe(true);
    for (const k of ["userId", "preparationId", "origin"] as const) {
      const rest: Record<string, unknown> = { ...ok };
      delete rest[k];
      expect(isGetMigratedBaselinePreparationResponse(rest), `missing ${k}`).toBe(false);
    }
    expect(isGetMigratedBaselinePreparationResponse({ ...ok, preparationId: `${PREP}${PREP}` })).toBe(false);
    expect(isGetMigratedBaselinePreparationResponse({ ...ok, userId: null })).toBe(false);
    expect(isGetMigratedBaselinePreparationResponse([ok])).toBe(false);
  });
});

describe("W4-D — typed failure classification", () => {
  it("the failure codes and their categories are exactly the golden's", () => {
    const fromGolden = golden.vectors.filter((v) => v.failure).map((v) => v.failure!);
    expect(fromGolden.map((f) => f.code).sort()).toEqual([...MIGRATED_BASELINE_PREPARATION_FAILURE_CODES].sort());
    for (const f of fromGolden) {
      expect(isMigratedBaselinePreparationFailureCode(f.code)).toBe(true);
      expect(MIGRATED_BASELINE_PREPARATION_FAILURE_CATEGORIES[f.code as keyof typeof MIGRATED_BASELINE_PREPARATION_FAILURE_CATEGORIES]).toBe(f.category);
    }
  });

  it("classifies a standard ApiError carrying the exact code AND its category", () => {
    for (const v of golden.vectors.filter((x) => x.failure)) {
      const body = { ...v.failure, message: "m", requestId: "r-1", timestamp: "2026-01-01T00:00:00Z" };
      expect(migratedBaselineFailureOf(body), v.name).toBe(v.failure!.code);
    }
  });

  it("a generic NOT_FOUND / untyped CONFLICT / wrong-category body is NOT a typed failure", () => {
    expect(migratedBaselineFailureOf({ code: "NOT_FOUND", category: "NOT_FOUND" })).toBeNull();
    expect(migratedBaselineFailureOf({ code: "CONFLICT", category: "CONFLICT" })).toBeNull();
    expect(migratedBaselineFailureOf({ code: "NO_MIGRATED_BASELINE_PREPARATION", category: "CONFLICT" })).toBeNull();
    expect(migratedBaselineFailureOf({ code: "MIGRATION_BASELINE_INTEGRITY_VIOLATION", category: "NOT_FOUND" })).toBeNull();
    expect(migratedBaselineFailureOf({ code: "NO_MIGRATED_BASELINE_PREPARATION" })).toBeNull();
  });

  it("rejects non-ApiError bodies and over-long fields", () => {
    for (const bad of [null, undefined, "NOT_FOUND", 404, [], {}, { code: 1, category: "NOT_FOUND" }, { code: "", category: "X" }]) {
      expect(isPlatformApiError(bad)).toBe(false);
      expect(migratedBaselineFailureOf(bad)).toBeNull();
    }
    expect(isPlatformApiError({ code: "x".repeat(129), category: "NOT_FOUND" })).toBe(false);
    expect(isPlatformApiError({ code: "X", category: "y".repeat(65) })).toBe(false);
  });
});
