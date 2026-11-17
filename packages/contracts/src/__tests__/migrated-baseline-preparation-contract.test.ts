/**
 * @fileoverview W4-C — `preparation.getMigratedBaselinePreparation` (MIGRATION_ROADMAP §M13.4, §R4): the neutral
 * contract for "trusted internal workload + learner → the persisted MIGRATION_BASELINE Preparation", and its
 * cross-runtime conformance.
 *
 * The OWNER (Spring Preparation) binds one internal GET transport. W4-C shipped it with NO Node consumer; W4-D adds exactly
 * ONE — the Read API's Preparation baseline client — plus this package's runtime guard. The tests below pin that allowlist
 * EXACTLY: any other Node file naming the contract fails. The golden vectors are the SAME language-neutral file the Java
 * suite reads (`contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json`), so Java
 * representation = generated neutral contract = TypeScript interpretation. No live Node→Spring call is made here.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { createConflictError, createNotFoundError } from "../errors.js";
import { generated } from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const QUERY = "queries/preparation.get-migrated-baseline-preparation.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/preparation.get-migrated-baseline-preparation.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json");
const SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";

interface Vector {
  name: string;
  request: Record<string, unknown>;
  domain?: Record<string, string>;
  response?: Record<string, string>;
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
  properties?: Record<string, { $ref?: string }>;
  required?: string[];
  enum?: string[];
  const?: string;
  additionalProperties?: boolean;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

const sha256 = (text: string) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");

let schema: { $id: string; "x-contract": Record<string, unknown>; $defs: Record<string, Def> };
let golden: Golden;

beforeAll(async () => {
  schema = await readJson(path.join(SCHEMA_ROOT, QUERY));
  golden = await readJson<Golden>(GOLDEN);
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C — the contract exists, is indexed and is current", () => {
  it("the schema is registered, reachable from index.json and covered by the registry", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();

    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, def] of [
      ["getMigratedBaselinePreparationRequest", "GetMigratedBaselinePreparationRequest"],
      ["getMigratedBaselinePreparationResponse", "GetMigratedBaselinePreparationResponse"],
      ["getMigratedBaselinePreparationFailureCode", "GetMigratedBaselinePreparationFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${QUERY_ID}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries the contract as a version-1 query with exactly its four defs", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "preparation.getMigratedBaselinePreparation");
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("query");
    expect(entry?.version).toBe(1);
    expect(entry?.schemaId).toBe(QUERY_ID);
    expect(entry?.compatibility).toBe("tolerant-reader");
    expect(entry?.defs).toEqual([
      "GetMigratedBaselinePreparationFailureCode",
      "GetMigratedBaselinePreparationRequest",
      "GetMigratedBaselinePreparationResponse",
      "MigratedBaselinePreparationOrigin",
    ]);
  });

  it("every generated target is present, current and orphan-free (generated output matches the schema)", async () => {
    const expected = await generateRelative();
    expect(await auditGenerated(expected)).toEqual([]);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const tsSource = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of [
      "GetMigratedBaselinePreparationRequest",
      "GetMigratedBaselinePreparationResponse",
      "GetMigratedBaselinePreparationFailureCode",
      "MigratedBaselinePreparationOrigin",
    ]) {
      expect(tsSource, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(tsSource).toMatch(/export type MigratedBaselinePreparationOrigin = 'migration_baseline';/);

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/data class GetMigratedBaselinePreparationRequest\(\s*val userId: String/);
    expect(kt).toMatch(/data class GetMigratedBaselinePreparationResponse\(/);
    expect(kt).toMatch(/enum class MigratedBaselinePreparationOrigin\(val wireValue: String\) \{\s*MigrationBaseline\("migration_baseline"\);/);
    expect(kt).toMatch(/enum class GetMigratedBaselinePreparationFailureCode\(/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type GetMigratedBaselinePreparationRequest struct \{\s*UserID string `json:"userId"`/);
    expect(go).toMatch(/type GetMigratedBaselinePreparationResponse struct/);
    expect(go).toMatch(/MigratedBaselinePreparationOriginMigrationBaseline\s+MigratedBaselinePreparationOrigin = "migration_baseline"/);
    expect(go).toMatch(/GetMigratedBaselinePreparationFailureCodeNOMIGRATEDBASELINEPREPARATION\s+GetMigratedBaselinePreparationFailureCode = "NO_MIGRATED_BASELINE_PREPARATION"/);
    expect(go).toMatch(/GetMigratedBaselinePreparationFailureCodeMIGRATIONBASELINEINTEGRITYVIOLATION\s+GetMigratedBaselinePreparationFailureCode = "MIGRATION_BASELINE_INTEGRITY_VIOLATION"/);

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const [cls, kind] of [
      ["GetMigratedBaselinePreparationRequest", "class"],
      ["GetMigratedBaselinePreparationResponse", "class"],
      ["GetMigratedBaselinePreparationFailureCode", "enum"],
      ["MigratedBaselinePreparationOrigin", "enum"],
    ] as const) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`${kind} ${cls}\\b`));
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C — the request names the learner, strictly, and selects nothing else", () => {
  async function validator() {
    const { def } = await resolveGraph();
    return def(QUERY, "GetMigratedBaselinePreparationRequest");
  }

  it("declares exactly one property — `userId` — and requires it", () => {
    const request = schema.$defs.GetMigratedBaselinePreparationRequest;
    expect(Object.keys(request.properties ?? {})).toEqual(["userId"]);
    expect(request.required).toEqual(["userId"]);
    expect(request.properties?.userId.$ref).toBe("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid");
  });

  it("offers no selector: nothing lets a consumer ask for the selected, newest, oldest or a specific Preparation", () => {
    const properties = Object.keys(schema.$defs.GetMigratedBaselinePreparationRequest.properties ?? {});
    for (const forbidden of ["preparationId", "id", "selected", "selector", "origin", "examVersionId", "curriculumVersionId", "limit", "cursor", "filter", "order", "include"]) {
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
    // The only deliberately closed request in the neutral tree is getSelectedPreparation's exact-empty one (asserted by W3-F).
    // This request names a field by design, so a closure would be an unjustified second exception: unknown request
    // properties are ignored by the contract, and the owner transport ignores them too (they never alter the answer).
    expect(schema.$defs.GetMigratedBaselinePreparationRequest.additionalProperties).toBeUndefined();
    const reg = await loadRegistry();
    const mod = reg.byId.get(QUERY_ID)!;
    expect(JSON.stringify(mod.doc)).not.toContain("additionalProperties");
    const validate = await validator();
    expect(validate({ userId: "00000000-0000-4000-8000-0000000e0001", preparationId: "00000000-0000-4000-8000-0000000f0001" })).toBe(true);
  });

  it("the generated TypeScript request type is exactly `{ userId: string }`", () => {
    const req: generated.GetMigratedBaselinePreparationRequest = { userId: "00000000-0000-4000-8000-0000000e0001" };
    expect(Object.keys(req)).toEqual(["userId"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C — the response is identity + provenance ONLY", () => {
  async function validator() {
    const { def } = await resolveGraph();
    return def(QUERY, "GetMigratedBaselinePreparationResponse");
  }

  it("exposes exactly userId, preparationId and origin — all required — and nothing else", () => {
    const response = schema.$defs.GetMigratedBaselinePreparationResponse;
    expect(Object.keys(response.properties ?? {}).sort()).toEqual(["origin", "preparationId", "userId"]);
    expect([...(response.required ?? [])].sort()).toEqual(["origin", "preparationId", "userId"]);
  });

  it("carries no full Preparation, selected pointer, pins, timestamps, migration metadata, status or free metadata", () => {
    const properties = Object.keys(schema.$defs.GetMigratedBaselinePreparationResponse.properties ?? {});
    for (const forbidden of [
      "preparation",
      "id",
      "selected",
      "selectedPreparation",
      "examVersionId",
      "curriculumVersionId",
      "createdAt",
      "migratedAt",
      "migratedFrom",
      "status",
      "metadata",
      "migration",
    ]) {
      expect(properties, forbidden).not.toContain(forbidden);
    }
  });

  it("`origin` is constrained to exactly `migration_baseline` — a user_created Preparation is unrepresentable", async () => {
    expect(schema.$defs.MigratedBaselinePreparationOrigin.const).toBe("migration_baseline");
    expect(schema.$defs.GetMigratedBaselinePreparationResponse.properties?.origin.$ref).toBe("#/$defs/MigratedBaselinePreparationOrigin");
    const validate = await validator();
    const good = golden.vectors[0].response!;
    expect(validate(good)).toBe(true);
    expect(validate({ ...good, origin: "user_created" })).toBe(false);
    expect(validate({ ...good, origin: "MIGRATION_BASELINE" })).toBe(false);
    expect(validate({ ...good, origin: "" })).toBe(false);
  });

  it("accepts every golden success response and REJECTS every golden rejected response", async () => {
    const validate = await validator();
    for (const v of golden.vectors.filter((x) => x.response)) expect(validate(v.response), v.name).toBe(true);
    for (const r of golden.rejectedResponses) expect(validate(r.response), r.name).toBe(false);
  });

  it("follows the CURRENT convention — extra response fields are tolerated by the schema; minimality is the exact declared property set", async () => {
    // Tolerant reader: a validator does not refuse unknown keys. What keeps the response minimal is (a) the exact property
    // set asserted above, (b) the generated types (exact key sets locked in neutral-parity.ts) and (c) the owner mapping.
    const validate = await validator();
    expect(validate({ ...golden.vectors[0].response!, examVersionId: "00000000-0000-4000-8000-0000000a0001" })).toBe(true);
  });

  it("the typed failure is exactly the two semantic codes — never NO_SELECTED_PREPARATION", () => {
    const codes = schema.$defs.GetMigratedBaselinePreparationFailureCode.enum;
    expect(codes).toEqual(["NO_MIGRATED_BASELINE_PREPARATION", "MIGRATION_BASELINE_INTEGRITY_VIOLATION"]);
    expect(codes).not.toContain("NO_SELECTED_PREPARATION");
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C — golden vectors: TypeScript interprets exactly what Java produced", () => {
  const successVectors = () => golden.vectors.filter((v) => v.response);

  it("the vector file is for this contract and uses only obviously synthetic identifiers", async () => {
    expect(golden.contract).toBe("preparation.getMigratedBaselinePreparation");
    expect(golden.contractVersion).toBe(1);
    const text = await readFile(GOLDEN, "utf8");
    const uuids = text.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g) ?? [];
    expect(uuids.length).toBeGreaterThan(0);
    for (const u of uuids) expect(u.toLowerCase().startsWith(SYNTHETIC_UUID_PREFIX), u).toBe(true);
    expect(golden.vectors.map((v) => v.name)).toEqual([
      "valid-baseline",
      "valid-baseline-second-learner",
      "no-migrated-baseline-preparation",
      "migration-baseline-integrity-violation",
    ]);
  });

  it("every request vector is exactly `{ userId }`", () => {
    for (const v of golden.vectors) expect(Object.keys(v.request), v.name).toEqual(["userId"]);
  });

  it("the response echoes the request learner and is exactly the owner's resolved domain identity + the baseline origin", () => {
    for (const v of successVectors()) {
      expect(v.response!.userId, v.name).toBe(v.request.userId);
      expect(v.response!.userId, v.name).toBe(v.domain!.userId);
      expect(v.response!.preparationId, v.name).toBe(v.domain!.preparationId);
      expect(v.response!.origin, v.name).toBe("migration_baseline");
      expect(Object.keys(v.response!).sort(), v.name).toEqual(["origin", "preparationId", "userId"]);
    }
  });

  it("the generated TypeScript type reconstructs every vector exactly — no field lost, none invented", () => {
    for (const v of successVectors()) {
      const r = v.response!;
      // typed construction: adding/removing a contract field breaks `npm run typecheck` here
      const typed: generated.GetMigratedBaselinePreparationResponse = {
        userId: r.userId,
        preparationId: r.preparationId,
        origin: r.origin as generated.MigratedBaselinePreparationOrigin,
      };
      expect(JSON.parse(JSON.stringify(typed)), v.name).toEqual(v.response);
    }
  });

  it("the two success vectors differ in every value, so nothing is hard-coded", () => {
    const [a, b] = successVectors().map((v) => v.response!);
    expect(a.userId).not.toBe(b.userId);
    expect(a.preparationId).not.toBe(b.preparationId);
  });

  it("no migration metadata, pin, timestamp or pointer ever appears in a success body", () => {
    for (const v of successVectors()) {
      expect(JSON.stringify(v.response)).not.toMatch(/migrated(At|From)|kpss-single-user|examVersion|curriculumVersion|createdAt|selected|"preparation"/i);
    }
  });

  it("the typed failure vectors are the contract's codes under NOT_FOUND / CONFLICT of the canonical taxonomy", () => {
    const failures = golden.vectors.filter((v) => v.failure);
    expect(failures.map((v) => [v.failure!.category, v.failure!.code])).toEqual([
      ["NOT_FOUND", "NO_MIGRATED_BASELINE_PREPARATION"],
      ["CONFLICT", "MIGRATION_BASELINE_INTEGRITY_VIOLATION"],
    ]);
    const codes: generated.GetMigratedBaselinePreparationFailureCode[] = failures.map((v) => v.failure!.code as generated.GetMigratedBaselinePreparationFailureCode);
    expect(codes).toEqual(schema.$defs.GetMigratedBaselinePreparationFailureCode.enum);
    // the Node error taxonomy names the same categories (code only — no transport status is asserted)
    expect(createNotFoundError("x").code).toBe("NOT_FOUND");
    expect(createConflictError("x").code).toBe("CONFLICT");
    for (const v of failures) expect(v.response, v.name).toBeUndefined(); // a failure is never a success body
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C — existing Preparation contracts are untouched", () => {
  // SHA-256 of each accepted file (CRLF-normalised) at the W4-B accepted state. Any change to a published v1 contract's
  // bytes — semantics, wording or transport status — fails here and needs its own, separately authorized contract slice.
  const ACCEPTED: Array<[string, string]> = [
    ["shared/preparation.v1.json", "b79f7f81cf7d76de835bf8ed24433df84d49c00fd00a20d4703d7bc880d0ad7d"],
    // W3-OWN-4 (decided 2026-11-11 by delegated owner authority) — the one separately authorized change: the transport
    // binding of the selected-Preparation query (x-contract.transport + the matching description sentence).
    ["queries/preparation.get-selected-preparation.v1.json", "4d075ff9422d279fd27ac75358199a7755b3e06b8ba76a87b3866f5da95f50ec"],
    ["queries/preparation.get-preparation.v1.json", "287a93503ed69dc81c269b2df5ead688e8baa3a0b0f3cbd8f1db27dda6b7899d"],
    ["commands/preparation.create-preparation.v1.json", "b791a4467f7918f33e906ccb7ba2895ed0a1164e77931210c2230c2839135b05"],
    // W6-C (WAVE6_EXECUTION_BRIEF §1 C20): only `x-contract.source` text changed ("NOT YET IMPLEMENTED" -> the real producer);
    // the payload shape is pinned unchanged by packages/contracts/src/__tests__/content-delivery-contracts.test.ts (f).
    ["events/preparation-created.v1.json", "1d8698aa04761a7c4404ab17ce45b57dfe5863f73bbeb08d5ae80d3cbb9144b0"],
  ];

  it.each(ACCEPTED)("%s is byte-identical (modulo line endings) to the accepted state", async (relpath, hash) => {
    expect(sha256(await readFile(path.join(SCHEMA_ROOT, relpath), "utf8"))).toBe(hash);
  });

  it("createPreparation and getPreparation keep their transport UNBOUND; only the baseline query and (W3-OWN-4) the selected query are bound", () => {
    for (const name of ["preparation.createPreparation", "preparation.getPreparation"]) {
      expect(String(NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === name)?.transport), name).toMatch(/^NOT BOUND/);
    }
    expect(String(NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "preparation.getSelectedPreparation")?.transport)).toMatch(
      /^GET \/v1\/internal\/preparation\/selected /,
    );
    const bound = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name.startsWith("preparation.") && !/^NOT BOUND/.test(String(e.transport ?? "NOT BOUND")));
    expect(bound.map((e) => e.name).sort()).toEqual(["preparation.getMigratedBaselinePreparation", "preparation.getSelectedPreparation"]);
  });

  it("the preparationCreated event is NOT the baseline source — its payload carries no provenance", async () => {
    const event = await readJson<{ $defs: { PreparationCreatedPayload: { properties: Record<string, unknown> } } }>(
      path.join(SCHEMA_ROOT, "events/preparation-created.v1.json"),
    );
    expect(Object.keys(event.$defs.PreparationCreatedPayload.properties).sort()).toEqual(["curriculumVersionId", "examVersionId", "preparationId", "userId"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-C / W4-D — the transport is the owner's internal GET; exactly one Node consumer is approved", () => {
  it("the contract binds exactly one internal workload-only GET route and defines no HTTP status", () => {
    const xc = schema["x-contract"];
    const transport = String(xc.transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/preparation\/migrated-baseline\?userId=<uuid>/);
    expect(transport).toMatch(/internal, workload-authenticated callers only/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    expect(transport).not.toMatch(/\b(POST|PUT|PATCH|DELETE)\b/);
    expect(xc.kind).toBe("query");
    expect(xc.name).toBe("preparation.getMigratedBaselinePreparation");
    for (const forbidden of ["status", "statusCode", "baseUrl", "rpc", "grpc"]) expect(Object.keys(xc), forbidden).not.toContain(forbidden);
  });

  async function walk(dir: string, into: string[] = []): Promise<string[]> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return into;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (["node_modules", "dist", "__tests__", "generated", "target"].includes(entry.name)) continue;
        await walk(full, into);
      } else if (/\.(ts|tsx|mjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
        into.push(full);
      }
    }
    return into;
  }

  it("the contract is named by EXACTLY the approved files: this package's guard and lock, and the Read API's one Preparation client", async () => {
    const token = /getMigratedBaselinePreparation|GetMigratedBaselinePreparation|MigratedBaselinePreparation|migrated-baseline|migratedBaseline/;
    const offenders: string[] = [];
    for (const dir of ["src", "services", "packages", "scripts"]) {
      for (const file of await walk(path.join(REPO_ROOT, dir))) {
        // `scripts/` legitimately hosts the codegen / boundary tooling that never names a contract by token
        if (token.test(await readFile(file, "utf8"))) offenders.push(path.relative(REPO_ROOT, file).replaceAll("\\", "/"));
      }
    }
    // equality (not "subset"): every approved file must really name it AND nothing else may — the BFF, the other
    // services, the other packages, scripts and the rest of the Read API (config, L4 layers, the helper) stay out
    expect(offenders.sort()).toEqual([
      "packages/contracts/src/index.ts", // the barrel re-export of the runtime guard
      "packages/contracts/src/migrated-baseline-preparation.ts", // the runtime guard (the W4-A pattern)
      "packages/contracts/src/neutral-parity.ts", // the compile-time lock
      // (the Read API barrel re-exports the client under its own names and does not name the contract itself)
      "services/read-api/src/sources/preparation-baseline-client.ts", // the ONE consumer
    ]);
  }, 120_000); // a whole-repo scan: the 30s default is too tight under the fully parallel suite

  it("the Read API consumes it through one approved client: three dependencies, one owner route, one auth site, no other owner's variables", async () => {
    const pkg = await readJson<{ dependencies: Record<string, string> }>(path.join(REPO_ROOT, "services/read-api/package.json"));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@kpss/contracts", "@kpss/service-core", "postgres"]);
    const files = await walk(path.join(REPO_ROOT, "services/read-api/src"));
    expect(files.length).toBeGreaterThan(15);
    for (const file of files) {
      const name = path.relative(REPO_ROOT, file).replaceAll("\\", "/");
      const text = await readFile(file, "utf8");
      expect(text, name).not.toMatch(/PREPARATION_(BASE_URL|API|SERVICE)/);
      if (name !== "services/read-api/src/sources/preparation-baseline-client.ts") {
        expect(text, name).not.toMatch(/\/v1\/internal\/preparation/);
      }
      if (name !== "services/read-api/src/sources/http-source-client.ts" && name !== "services/read-api/src/index.ts") {
        expect(text, name).not.toMatch(/createServiceAuthHeaders/);
      }
    }
  });
});
