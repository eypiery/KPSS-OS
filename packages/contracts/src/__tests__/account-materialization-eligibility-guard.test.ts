/**
 * W4-H — the Node RUNTIME guard of `account.getMaterializationEligibility` v1
 * (`src/account-materialization-eligibility.ts`), proven against the SAME language-neutral golden file the Java suite
 * reads (`contracts/conformance/account.get-materialization-eligibility.v1.golden.json`) and the schema's failure enum.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import {
  MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES,
  MATERIALIZATION_ELIGIBILITY_FAILURE_CODES,
  isGetMaterializationEligibilityRequest,
  isGetMaterializationEligibilityResponse,
  isMaterializationEligibilityFailureCode,
  materializationEligibilityFailureOf,
} from "../account-materialization-eligibility.js";
import * as root from "../index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/account.get-materialization-eligibility.v1.golden.json");
const SCHEMA = path.join(REPO_ROOT, "contracts/schema/queries/account.get-materialization-eligibility.v1.json");

interface Vector {
  name: string;
  request: unknown;
  response?: unknown;
  failure?: { code: string; category: string };
}
interface Golden {
  vectors: Vector[];
  rejectedRequests: Array<{ name: string; request: unknown }>;
  rejectedResponses: Array<{ name: string; response: unknown }>;
}

let golden: Golden;
let schemaCodes: string[];
beforeAll(async () => {
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
  const schema = JSON.parse(await readFile(SCHEMA, "utf8")) as { $defs: { GetMaterializationEligibilityFailureCode: { enum: string[] } } };
  schemaCodes = schema.$defs.GetMaterializationEligibilityFailureCode.enum;
});

const USER = "00000000-0000-4000-8000-0000000a0001";

describe("W4-H — request guard", () => {
  it("accepts every golden request vector and rejects every golden rejected request", () => {
    expect(golden.vectors.length).toBeGreaterThan(0);
    expect(golden.rejectedRequests.length).toBeGreaterThan(0);
    for (const v of golden.vectors) expect(isGetMaterializationEligibilityRequest(v.request), v.name).toBe(true);
    for (const r of golden.rejectedRequests) expect(isGetMaterializationEligibilityRequest(r.request), r.name).toBe(false);
  });

  it("rejects non-objects, arrays and a non-UUID userId", () => {
    for (const bad of [null, undefined, "x", 1, [], [{ userId: USER }], { userId: "not-a-uuid" }, { userId: 7 }]) {
      expect(isGetMaterializationEligibilityRequest(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("W4-H — response guard", () => {
  it("accepts every golden success response and rejects every golden rejected response", () => {
    const successes = golden.vectors.filter((v) => v.response !== undefined);
    expect(successes.length).toBeGreaterThan(0);
    expect(golden.rejectedResponses.length).toBeGreaterThan(0);
    for (const v of successes) expect(isGetMaterializationEligibilityResponse(v.response), v.name).toBe(true);
    for (const r of golden.rejectedResponses) expect(isGetMaterializationEligibilityResponse(r.response), r.name).toBe(false);
  });

  it("requires eligible to be exactly true", () => {
    expect(isGetMaterializationEligibilityResponse({ userId: USER, eligible: true })).toBe(true);
    for (const eligible of [false, "true", 1, 0, NaN, null, undefined]) {
      expect(isGetMaterializationEligibilityResponse({ userId: USER, eligible }), String(eligible)).toBe(false);
    }
    expect(isGetMaterializationEligibilityResponse({ userId: USER })).toBe(false);
  });

  it("requires a strict UUID userId and a plain object", () => {
    for (const bad of [null, [], "x", { eligible: true }, { userId: "nope", eligible: true }, { userId: `${USER}x`, eligible: true }]) {
      expect(isGetMaterializationEligibilityResponse(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("tolerates unknown additional fields (tolerant-reader)", () => {
    expect(isGetMaterializationEligibilityResponse({ userId: USER, eligible: true, extra: "x" })).toBe(true);
    expect(isGetMaterializationEligibilityRequest({ userId: USER, extra: 1 })).toBe(true);
  });
});

describe("W4-H — typed failure classification", () => {
  it("the failure codes are exactly the schema enum", () => {
    expect([...MATERIALIZATION_ELIGIBILITY_FAILURE_CODES].sort()).toEqual([...schemaCodes].sort());
    expect(Object.keys(MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES).sort()).toEqual([...schemaCodes].sort());
  });

  it("the golden's failure codes and categories match the guard's", () => {
    const fromGolden = golden.vectors.flatMap((v) => (v.failure ? [v.failure] : []));
    expect(fromGolden.length).toBeGreaterThan(0);
    expect([...new Set(fromGolden.map((f) => f.code))].sort()).toEqual([...MATERIALIZATION_ELIGIBILITY_FAILURE_CODES].sort());
    for (const f of fromGolden) {
      expect(isMaterializationEligibilityFailureCode(f.code), f.code).toBe(true);
      expect(MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES[f.code as keyof typeof MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES], f.code).toBe(
        f.category,
      );
      expect(materializationEligibilityFailureOf(f), f.code).toBe(f.code);
    }
  });

  it("the category map is the declared taxonomy mapping", () => {
    expect(MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES).toEqual({
      MATERIALIZATION_NOT_ELIGIBLE: "CONFLICT",
      MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED: "NOT_FOUND",
    });
  });

  it("the predicate rejects unknown codes and non-strings", () => {
    for (const bad of ["", "NOPE", "materialization_not_eligible", null, undefined, 1, {}]) {
      expect(isMaterializationEligibilityFailureCode(bad), String(bad)).toBe(false);
    }
  });

  it("a body is a typed failure only with the matching code AND category", () => {
    expect(materializationEligibilityFailureOf({ code: "MATERIALIZATION_NOT_ELIGIBLE", category: "CONFLICT", message: "x" })).toBe(
      "MATERIALIZATION_NOT_ELIGIBLE",
    );
    expect(materializationEligibilityFailureOf({ code: "MATERIALIZATION_NOT_ELIGIBLE", category: "NOT_FOUND" })).toBeNull();
    expect(materializationEligibilityFailureOf({ code: "OTHER", category: "CONFLICT" })).toBeNull();
    expect(materializationEligibilityFailureOf({ category: "NOT_FOUND" })).toBeNull();
    expect(materializationEligibilityFailureOf(null)).toBeNull();
  });

  it("rejects non-envelope bodies, non-string fields and over-long fields", () => {
    for (const bad of [null, undefined, "NOT_FOUND", 404, [], {}, { code: 1, category: "CONFLICT" }, { code: "", category: "CONFLICT" }, { code: "MATERIALIZATION_NOT_ELIGIBLE", category: "" }]) {
      expect(materializationEligibilityFailureOf(bad)).toBeNull();
    }
    expect(materializationEligibilityFailureOf({ code: "x".repeat(129), category: "CONFLICT" })).toBeNull();
    expect(materializationEligibilityFailureOf({ code: "MATERIALIZATION_NOT_ELIGIBLE", category: "y".repeat(65) })).toBeNull();
  });
});

describe("W4-H — root export", () => {
  it("the guard is exported from the @kpss/contracts root", () => {
    expect(root.isGetMaterializationEligibilityRequest).toBe(isGetMaterializationEligibilityRequest);
    expect(root.isGetMaterializationEligibilityResponse).toBe(isGetMaterializationEligibilityResponse);
    expect(root.isMaterializationEligibilityFailureCode).toBe(isMaterializationEligibilityFailureCode);
    expect(root.MATERIALIZATION_ELIGIBILITY_FAILURE_CODES).toBe(MATERIALIZATION_ELIGIBILITY_FAILURE_CODES);
    expect(root.MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES).toBe(MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES);
    expect(root.materializationEligibilityFailureOf).toBe(materializationEligibilityFailureOf);
  });
});

describe("W4-H — isolation and naming fence", () => {
  it("account-materialization-eligibility does not import from or name migrated-baseline-preparation", async () => {
    const source = await readFile(path.join(REPO_ROOT, "packages/contracts/src/account-materialization-eligibility.ts"), "utf8");
    expect(source).not.toContain("migrated-baseline-preparation");
    expect(source).not.toContain("preparation.");
  });
});
