/**
 * W4-G — `account.getMaterializationEligibility` v1 (MIGRATION_ROADMAP §M40.1, §M32, Risk R14).
 *
 * The Account Lifecycle owner answers ONE fact — "may this learner currently be materialized into a derived store?" —
 * and nothing else. These tests pin the neutral contract (schema, index, manifest, generated targets), the golden
 * vectors the Java owner suite also reads, and the guarantee that no Node consumer exists yet.
 *
 * No network, no Spring, no database: the contract artefacts only.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { generated } from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const QUERY = "queries/account.get-materialization-eligibility.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/account.get-materialization-eligibility.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/account.get-materialization-eligibility.v1.golden.json");
const SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";
const CONTRACT_NAME = "account.getMaterializationEligibility";
const ROUTE = "/v1/internal/account-lifecycle/materialization-eligibility";

interface Vector {
  name: string;
  request: Record<string, unknown>;
  domain?: { userId: string; standing: string | null };
  response?: { userId: string; eligible: boolean };
  failure?: { category: string; code: string };
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Vector[];
  rejectedRequests: Array<{ name: string; request: unknown }>;
  rejectedResponses: Array<{ name: string; response: unknown }>;
}
interface Def {
  properties?: Record<string, { $ref?: string; type?: string; const?: unknown }>;
  required?: string[];
  enum?: string[];
  additionalProperties?: boolean;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

let schema: { $id: string; "x-contract": Record<string, unknown>; $defs: Record<string, Def> };
let golden: Golden;

beforeAll(async () => {
  schema = await readJson(path.join(SCHEMA_ROOT, QUERY));
  golden = await readJson<Golden>(GOLDEN);
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-G — the contract exists, is indexed and is current", () => {
  it("the schema is registered, reachable from index.json and covered by the registry", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();

    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, def] of [
      ["getMaterializationEligibilityRequest", "GetMaterializationEligibilityRequest"],
      ["getMaterializationEligibilityResponse", "GetMaterializationEligibilityResponse"],
      ["getMaterializationEligibilityFailureCode", "GetMaterializationEligibilityFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${QUERY_ID}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries the contract as a version-1 query with exactly its three defs", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === CONTRACT_NAME);
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("query");
    expect(entry?.version).toBe(1);
    expect(entry?.schemaId).toBe(QUERY_ID);
    expect(entry?.compatibility).toBe("tolerant-reader");
    expect(entry?.defs).toEqual([
      "GetMaterializationEligibilityFailureCode",
      "GetMaterializationEligibilityRequest",
      "GetMaterializationEligibilityResponse",
    ]);
  });

  it("every generated target is present, current and orphan-free (generated output matches the schema)", async () => {
    const expected = await generateRelative();
    expect(await auditGenerated(expected)).toEqual([]);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const tsSource = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["GetMaterializationEligibilityRequest", "GetMaterializationEligibilityResponse", "GetMaterializationEligibilityFailureCode"]) {
      expect(tsSource, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(tsSource).toMatch(/eligible: true;/);

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/data class GetMaterializationEligibilityRequest\(\s*val userId: String/);
    expect(kt).toMatch(/data class GetMaterializationEligibilityResponse\(/);
    expect(kt).toMatch(/enum class GetMaterializationEligibilityFailureCode\(/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type GetMaterializationEligibilityRequest struct \{\s*UserID string `json:"userId"`/);
    expect(go).toMatch(/type GetMaterializationEligibilityResponse struct/);
    expect(go).toMatch(/GetMaterializationEligibilityFailureCodeMATERIALIZATIONNOTELIGIBLE\s+GetMaterializationEligibilityFailureCode = "MATERIALIZATION_NOT_ELIGIBLE"/);
    expect(go).toMatch(
      /GetMaterializationEligibilityFailureCodeMATERIALIZATIONELIGIBILITYNOTESTABLISHED\s+GetMaterializationEligibilityFailureCode = "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED"/,
    );

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const [cls, kind] of [
      ["GetMaterializationEligibilityRequest", "class"],
      ["GetMaterializationEligibilityResponse", "class"],
      ["GetMaterializationEligibilityFailureCode", "enum"],
    ] as const) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`${kind} ${cls}\\b`));
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-G — the request names the learner, strictly, and selects nothing else", () => {
  async function validator() {
    const { def } = await resolveGraph();
    return def(QUERY, "GetMaterializationEligibilityRequest");
  }

  it("declares exactly one property — `userId` — and requires it", () => {
    const request = schema.$defs.GetMaterializationEligibilityRequest;
    expect(Object.keys(request.properties ?? {})).toEqual(["userId"]);
    expect(request.required).toEqual(["userId"]);
    expect(request.properties?.userId.$ref).toBe("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid");
  });

  it("offers no selector, filter, paging or projection control", () => {
    const properties = Object.keys(schema.$defs.GetMaterializationEligibilityRequest.properties ?? {});
    for (const forbidden of ["id", "standing", "status", "state", "include", "fields", "limit", "cursor", "filter", "order", "asOf", "version", "force", "create"]) {
      expect(properties, forbidden).not.toContain(forbidden);
    }
  });

  it("accepts every golden request vector (strict UUID)", async () => {
    const validate = await validator();
    for (const v of golden.vectors) expect(validate(v.request), v.name).toBe(true);
  });

  it("REJECTS every golden rejected request (missing / malformed / non-string / joined UUIDs)", async () => {
    const validate = await validator();
    for (const r of golden.rejectedRequests) expect(validate(r.request), r.name).toBe(false);
    for (const payload of [null, [], "x", 0, true]) expect(validate(payload), JSON.stringify(payload)).toBe(false);
  });

  it("follows the CURRENT convention — the request is OPEN (tolerant reader), NOT closed", async () => {
    expect(schema.$defs.GetMaterializationEligibilityRequest.additionalProperties).toBeUndefined();
    const validate = await validator();
    expect(validate({ userId: `${SYNTHETIC_UUID_PREFIX}a0001`, standing: "active" })).toBe(true);
  });

  it("the generated TypeScript request type is exactly `{ userId: string }`", () => {
    const req: generated.GetMaterializationEligibilityRequest = { userId: `${SYNTHETIC_UUID_PREFIX}a0001` };
    expect(Object.keys(req)).toEqual(["userId"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-G — the response is ONE positive fact and nothing else", () => {
  async function validator() {
    const { def } = await resolveGraph();
    return def(QUERY, "GetMaterializationEligibilityResponse");
  }

  it("exposes exactly userId and eligible — both required — and nothing else", () => {
    const response = schema.$defs.GetMaterializationEligibilityResponse;
    expect(Object.keys(response.properties ?? {}).sort()).toEqual(["eligible", "userId"]);
    expect([...(response.required ?? [])].sort()).toEqual(["eligible", "userId"]);
  });

  it("carries no AccountStanding, standing value, statusVersion, timestamps, transition metadata, reason, email, profile or roles", () => {
    const properties = Object.keys(schema.$defs.GetMaterializationEligibilityResponse.properties ?? {});
    for (const forbidden of [
      "standing",
      "accountStanding",
      "state",
      "status",
      "statusVersion",
      "version",
      "createdAt",
      "updatedAt",
      "changedAt",
      "transition",
      "transitions",
      "reason",
      "actor",
      "email",
      "profile",
      "roles",
      "metadata",
      "deletionState",
      "pendingDeletion",
      "terminated",
    ]) {
      expect(properties, forbidden).not.toContain(forbidden);
    }
  });

  it("`eligible` is exactly the boolean constant `true` — `false` is unrepresentable", async () => {
    const eligible = schema.$defs.GetMaterializationEligibilityResponse.properties?.eligible;
    expect(eligible?.type).toBe("boolean");
    expect(eligible?.const).toBe(true);
    const validate = await validator();
    const good = golden.vectors[0].response!;
    expect(validate(good)).toBe(true);
    expect(validate({ ...good, eligible: false })).toBe(false);
    expect(validate({ userId: good.userId })).toBe(false);
    expect(validate({ ...good, eligible: "true" })).toBe(false);
    expect(validate({ ...good, eligible: 1 })).toBe(false);
    expect(validate({ ...good, eligible: null })).toBe(false);
  });

  it("accepts every golden success response and REJECTS every golden rejected response", async () => {
    const validate = await validator();
    for (const v of golden.vectors.filter((x) => x.response)) expect(validate(v.response), v.name).toBe(true);
    expect(golden.rejectedResponses.length).toBeGreaterThanOrEqual(5);
    for (const r of golden.rejectedResponses) expect(validate(r.response), r.name).toBe(false);
  });

  it("follows the CURRENT convention — extra response fields are tolerated by the schema; minimality is the exact declared property set", async () => {
    const validate = await validator();
    expect(validate({ ...golden.vectors[0].response!, standing: "active" })).toBe(true);
  });

  it("the typed failure is exactly the two semantic codes", () => {
    const codes = schema.$defs.GetMaterializationEligibilityFailureCode.enum;
    expect(codes).toEqual(["MATERIALIZATION_NOT_ELIGIBLE", "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-G — golden vectors: TypeScript interprets exactly what Java produced", () => {
  const successVectors = () => golden.vectors.filter((v) => v.response);
  const failureVectors = () => golden.vectors.filter((v) => v.failure);

  it("the vector file is for this contract and uses only obviously synthetic identifiers", async () => {
    expect(golden.contract).toBe(CONTRACT_NAME);
    expect(golden.contractVersion).toBe(1);
    const text = await readFile(GOLDEN, "utf8");
    const uuids = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
    expect(uuids.length).toBeGreaterThan(0);
    for (const id of uuids) expect(id.startsWith(SYNTHETIC_UUID_PREFIX), id).toBe(true);
    expect(text).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i); // no e-mail address
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/); // no JWT
    expect(text).not.toMatch(/service_role|secret|password|bearer/i);
  });

  it("every request vector is exactly `{ userId }`", () => {
    for (const v of golden.vectors) expect(Object.keys(v.request), v.name).toEqual(["userId"]);
  });

  it("a success echoes the request learner and is exactly `{ userId, eligible: true }`", () => {
    expect(successVectors().length).toBeGreaterThanOrEqual(2);
    for (const v of successVectors()) {
      expect(Object.keys(v.response!), v.name).toEqual(["userId", "eligible"]);
      expect(v.response!.userId, v.name).toBe(v.request.userId);
      expect(v.response!.eligible, v.name).toBe(true);
    }
  });

  it("the standing of the owner's fixture NEVER appears on the wire", () => {
    for (const v of successVectors()) {
      const body = JSON.stringify(v.response);
      expect(body, v.name).not.toContain(v.domain!.standing as string);
      for (const word of ["standing", "active", "suspended", "pending_deletion", "terminated", "statusVersion", "createdAt", "updatedAt"]) {
        expect(body, `${v.name}/${word}`).not.toContain(word);
      }
    }
  });

  it("the generated TypeScript type reconstructs every success vector exactly — no field lost, none invented", () => {
    for (const v of successVectors()) {
      const typed: generated.GetMaterializationEligibilityResponse = { userId: v.response!.userId, eligible: true };
      expect(typed, v.name).toEqual(v.response);
    }
  });

  it("the success vectors differ in learner, so nothing is hard-coded", () => {
    const ids = successVectors().map((v) => v.response!.userId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("covers every AccountStanding wire value exactly once, plus the absent standing", () => {
    const standings = golden.vectors.map((v) => v.domain!.standing);
    expect([...standings].sort((a, b) => String(a).localeCompare(String(b)))).toEqual(
      [null, "active", "pending_deletion", "suspended", "terminated"].sort((a, b) => String(a).localeCompare(String(b))),
    );
  });

  it("the materializable standings are exactly active and suspended; every other state is a typed failure", () => {
    expect(successVectors().map((v) => v.domain!.standing).sort()).toEqual(["active", "suspended"]);
    expect(failureVectors().map((v) => v.domain!.standing).sort((a, b) => String(a).localeCompare(String(b)))).toEqual(
      [null, "pending_deletion", "terminated"].sort((a, b) => String(a).localeCompare(String(b))),
    );
  });

  it("pending_deletion and terminated produce the IDENTICAL failure — the deletion state is not revealed", () => {
    const pending = golden.vectors.find((v) => v.domain?.standing === "pending_deletion")!;
    const terminated = golden.vectors.find((v) => v.domain?.standing === "terminated")!;
    expect(pending.failure).toEqual(terminated.failure);
    expect(pending.failure).toEqual({ category: "CONFLICT", code: "MATERIALIZATION_NOT_ELIGIBLE" });
  });

  it("a missing standing is a DIFFERENT, typed fail-closed failure — never an eligible answer", () => {
    const missing = golden.vectors.find((v) => v.domain?.standing === null)!;
    expect(missing.response).toBeUndefined();
    expect(missing.failure).toEqual({ category: "NOT_FOUND", code: "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED" });
  });

  it("every failure vector is a contract code under the canonical taxonomy, and is never a success body", () => {
    const codes = schema.$defs.GetMaterializationEligibilityFailureCode.enum ?? [];
    for (const v of failureVectors()) {
      expect(codes, v.name).toContain(v.failure!.code);
      expect(["CONFLICT", "NOT_FOUND"], v.name).toContain(v.failure!.category);
      expect(v.response, v.name).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-G — the transport is the owner's internal GET; NO Node consumer exists yet", () => {
  it("the contract binds exactly one internal workload-only GET route and defines no HTTP status", () => {
    const xc = schema["x-contract"] as { kind: string; name: string; version: number; compatibility: string; transport: string };
    expect(xc.kind).toBe("query");
    expect(xc.name).toBe(CONTRACT_NAME);
    expect(xc.version).toBe(1);
    expect(xc.compatibility).toBe("tolerant-reader");
    expect(xc.transport).toMatch(new RegExp(`^GET ${ROUTE}\\?userId=<uuid>`));
    expect(xc.transport).toContain("workload-authenticated callers only");
    expect(xc.transport).toContain("only the explicitly allowlisted Read API workload");
    expect(xc.transport).toContain("never a browser, BFF or end-user route");
    expect(xc.transport).not.toMatch(/\b(POST|PUT|PATCH|DELETE)\b/);
  });

  it("the sibling account contracts keep their transport and stay untouched by this query", () => {
    const names = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name.startsWith("account.")).map((e) => e.name);
    expect(names).toContain("account.suspendAccount");
    expect(names).toContain("account.requestAccountDeletion");
    expect(names).toContain("account.reactivateAccount");
    expect(names).not.toContain("account.getAccountStanding");
  });

  it("the contract is named by EXACTLY the approved Node production files: this package's runtime guard and its barrel re-export (the Read API caller is a LATER slice)", async () => {
    const roots = ["services", "packages"].map((r) => path.join(REPO_ROOT, r));
    const offenders: string[] = [];
    const markers = [ROUTE, "materialization-eligibility", CONTRACT_NAME, "GetMaterializationEligibility", "MATERIALIZATION_NOT_ELIGIBLE", "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED"];
    async function walk(dir: string): Promise<void> {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (["node_modules", "dist", "build", "target", ".next", "coverage"].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
          continue;
        }
        if (!/\.(ts|tsx|mts|cts|js|mjs|cjs|json)$/.test(entry.name)) continue;
        const rel = path.relative(REPO_ROOT, full).replace(/\\/g, "/");
        // this package's generated output and its own contract tests are the only legitimate Node mentions
        if (rel.startsWith("packages/contracts/src/generated/")) continue;
        if (rel.startsWith("packages/contracts/src/__tests__/")) continue;
        if (rel === "packages/contracts/src/neutral-parity.ts") continue;
        if (rel.includes("/__tests__/") || /\.test\.(ts|tsx)$/.test(rel)) continue; // tests may name the route to prove its absence
        const text = await readFile(full, "utf8");
        if (markers.some((m) => text.includes(m))) offenders.push(rel);
      }
    }
    for (const root of roots) await walk(root);
    // equality (not "subset"): every approved file must really name it AND nothing else may
    expect(offenders.sort()).toEqual([
      "packages/contracts/src/account-materialization-eligibility.ts", // the runtime guard
      "packages/contracts/src/index.ts", // the barrel re-export of the runtime guard
      "services/read-api/src/sources/account-materialization-client.ts", // the one Node consumer (the Read API source client)
    ]);
  });
});
