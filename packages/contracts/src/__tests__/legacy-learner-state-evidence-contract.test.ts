/**
 * @fileoverview W3-N1 — `migration.getLegacyLearnerStateEvidence` v1 (MIGRATION_ROADMAP §M13.4): the neutral contract for
 * "which learners does this legacy owner hold KPSS learner-state for, and in which datasets" — the cross-runtime source of
 * the Spring Preparation `LegacyLearnerSource` port.
 *
 * Pinned here: the contract is registered, generated into every target and current; the dataset vocabulary is EXACTLY the
 * Spring `LegacyLearnerStateDataset` enum (read from the Java source, in order); the response is evidence, not data (no
 * row field can appear); the runtime validator agrees with the compiled JSON Schema on every golden vector and on every
 * rejected payload the schema can express; and the page assembly owners use is deterministic and fails closed.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  LEGACY_LEARNER_STATE_DATASETS,
  LEGACY_LEARNER_STATE_DATASETS_BY_OWNER,
  LEGACY_LEARNER_STATE_EVIDENCE_PATHS,
  LEGACY_LEARNER_STATE_OWNERS,
  assembleLegacyLearnerStateEvidencePage,
  canonicalDatasetOrder,
  compareLearnerIds,
  isGetLegacyLearnerStateEvidenceRequest,
  isGetLegacyLearnerStateEvidenceResponse,
  type LegacyLearnerStateDataset,
} from "../legacy-learner-state-evidence.js";

const QUERY = "queries/migration.get-legacy-learner-state-evidence.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/migration.get-legacy-learner-state-evidence.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/migration.get-legacy-learner-state-evidence.v1.golden.json");
const JAVA_ENUM = path.join(
  REPO_ROOT,
  "services/spring-platform/platform-preparation/src/main/java/dev/kpssos/platform/preparation/LegacyLearnerStateDataset.java",
);
const SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";

interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Array<{ name: string; request: unknown; response: { owner: string; learners: Array<{ userId: string; datasets: string[] }>; nextAfterUserId: string | null } }>;
  confirmedLearners: Array<{ userId: string; stateEvidence: string[] }>;
  rejectedRequests: Array<{ name: string; request: unknown }>;
  rejectedResponses: Array<{ name: string; response: unknown }>;
}

type Validate = ((value: unknown) => boolean) & { errors?: unknown };

let golden: Golden;
let schema: { "x-contract": Record<string, unknown>; $defs: Record<string, { properties?: Record<string, unknown>; required?: string[]; enum?: string[] }> };
let validateRequest: Validate;
let validateResponse: Validate;

beforeAll(async () => {
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, QUERY), "utf8"));
  const reg = await loadRegistry();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  validateRequest = ajv.getSchema(`${QUERY_ID}#/$defs/GetLegacyLearnerStateEvidenceRequest`) as Validate;
  validateResponse = ajv.getSchema(`${QUERY_ID}#/$defs/GetLegacyLearnerStateEvidenceResponse`) as Validate;
});

describe("W3-N1 — the contract exists, is indexed and is current", () => {
  it("is registered, reachable from index.json and covered by the registry", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
  });

  it("the manifest carries it as a version-1 tolerant-reader query with exactly its five defs", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "migration.getLegacyLearnerStateEvidence");
    expect(entry?.kind).toBe("query");
    expect(entry?.version).toBe(1);
    expect(entry?.schemaId).toBe(QUERY_ID);
    expect(entry?.compatibility).toBe("tolerant-reader");
    expect(entry?.defs).toEqual([
      "GetLegacyLearnerStateEvidenceRequest",
      "GetLegacyLearnerStateEvidenceResponse",
      "LegacyLearnerStateDataset",
      "LegacyLearnerStateEvidence",
      "LegacyLearnerStateOwner",
    ]);
  });

  it("every generated target is present, current and orphan-free", async () => {
    expect(await auditGenerated(await generateRelative())).toEqual([]);
  });

  it("the transport names the three owner routes and the single allowlisted platform caller", () => {
    const transport = String(schema["x-contract"].transport);
    for (const owner of ["progress", "planner", "exams"]) expect(transport).toContain(owner);
    expect(transport).toContain("/learner-state-evidence?afterUserId=&limit=");
    expect(transport).toContain("`platform-preparation`");
    expect(Object.values(LEGACY_LEARNER_STATE_EVIDENCE_PATHS)).toEqual([
      "/v1/internal/progress/learner-state-evidence",
      "/v1/internal/planner/learner-state-evidence",
      "/v1/internal/exams/learner-state-evidence",
    ]);
  });
});

describe("W3-N1 — the vocabulary is exactly the Spring LegacyLearnerStateDataset enum", () => {
  it("schema enum = runtime constant = Java enum constants, in order", async () => {
    const java = await readFile(JAVA_ENUM, "utf8");
    const declaration = "public enum LegacyLearnerStateDataset {";
    expect(java).toContain(declaration);
    const body = java.slice(java.indexOf(declaration) + declaration.length, java.lastIndexOf("}"));
    const javaConstants = body
      .replace(/\/\/.*$/gm, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    expect(javaConstants).toEqual([...LEGACY_LEARNER_STATE_DATASETS]);
    expect(schema.$defs.LegacyLearnerStateDataset.enum).toEqual([...LEGACY_LEARNER_STATE_DATASETS]);
  });

  it("the three owners partition the vocabulary exactly (every label belongs to exactly one owner)", () => {
    const all = LEGACY_LEARNER_STATE_OWNERS.flatMap((o) => [...LEGACY_LEARNER_STATE_DATASETS_BY_OWNER[o]]);
    expect(all).toEqual([...LEGACY_LEARNER_STATE_DATASETS]);
    expect(new Set(all).size).toBe(all.length);
    expect(schema.$defs.LegacyLearnerStateOwner.enum).toEqual([...LEGACY_LEARNER_STATE_OWNERS]);
  });

  it("an account is never evidence: no auth / profile / settings / insight / content label exists", () => {
    for (const label of LEGACY_LEARNER_STATE_DATASETS) expect(label).not.toMatch(/AUTH|USER$|USERS|PROFILE|SETTING|PREFERENCE|INSIGHT|DAILY_METRIC|CONTENT/);
  });
});

describe("W3-N1 — evidence, not data", () => {
  it("a learner entry declares exactly userId + datasets; the response exactly owner + learners + nextAfterUserId", () => {
    expect(Object.keys(schema.$defs.LegacyLearnerStateEvidence.properties ?? {}).sort()).toEqual(["datasets", "userId"]);
    expect(schema.$defs.LegacyLearnerStateEvidence.required).toEqual(["userId", "datasets"]);
    expect(Object.keys(schema.$defs.GetLegacyLearnerStateEvidenceResponse.properties ?? {}).sort()).toEqual(["learners", "nextAfterUserId", "owner"]);
  });

  it("the request names no learner — it enumerates; it never answers for one user", () => {
    expect(Object.keys(schema.$defs.GetLegacyLearnerStateEvidenceRequest.properties ?? {}).sort()).toEqual(["afterUserId", "limit"]);
  });
});

describe("W3-N1 — golden vectors: runtime validator == compiled schema", () => {
  it("uses only obviously synthetic identifiers and is for this contract", () => {
    expect(golden.contract).toBe("migration.getLegacyLearnerStateEvidence");
    expect(golden.contractVersion).toBe(1);
    const ids = JSON.stringify(golden).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(id.startsWith(SYNTHETIC_UUID_PREFIX)).toBe(true);
  });

  it("accepts every golden request and response, in both validators", () => {
    for (const v of golden.vectors) {
      expect(validateRequest(v.request), v.name).toBe(true);
      expect(isGetLegacyLearnerStateEvidenceRequest(v.request), v.name).toBe(true);
      expect(validateResponse(v.response), `${v.name}: ${JSON.stringify(validateResponse.errors)}`).toBe(true);
      expect(isGetLegacyLearnerStateEvidenceResponse(v.response), v.name).toBe(true);
    }
  });

  it("rejects every golden rejected request, in both validators", () => {
    for (const r of golden.rejectedRequests) {
      expect(validateRequest(r.request), r.name).toBe(false);
      expect(isGetLegacyLearnerStateEvidenceRequest(r.request), r.name).toBe(false);
    }
  });

  it("the runtime validator rejects every golden rejected response; the schema rejects every one it can express", () => {
    // ordering / cursor-consistency / canonical-order invariants are documented semantics a JSON Schema cannot express;
    // the runtime validator enforces them in addition to everything the schema enforces.
    const semanticOnly = new Set(["non-canonical-label-order", "descending-learners", "repeated-learner", "cursor-not-last-learner", "cursor-on-empty-page", "foreign-dataset-label"]);
    for (const r of golden.rejectedResponses) {
      expect(isGetLegacyLearnerStateEvidenceResponse(r.response), r.name).toBe(false);
      if (!semanticOnly.has(r.name)) expect(validateResponse(r.response), r.name).toBe(false);
      else expect(validateResponse(r.response), `${r.name} is schema-valid (semantic-only rejection)`).toBe(true);
    }
  });

  it("each vector's page is exactly what the owner-side assembly produces from its (userId, dataset) rows", () => {
    for (const v of golden.vectors) {
      const owner = v.response.owner as (typeof LEGACY_LEARNER_STATE_OWNERS)[number];
      const rows = v.response.learners.flatMap((l) => [...l.datasets].reverse().map((dataset) => ({ userId: l.userId, dataset })));
      const limit = typeof (v.request as { limit?: number }).limit === "number" ? (v.request as { limit: number }).limit : 500;
      expect(assembleLegacyLearnerStateEvidencePage(owner, rows.reverse(), limit), v.name).toEqual(v.response);
    }
  });

  it("merging the owners' pages per learner yields exactly the golden confirmed learners (what Preparation consumes)", () => {
    const merged = new Map<string, Set<LegacyLearnerStateDataset>>();
    for (const v of golden.vectors) {
      for (const l of v.response.learners) {
        const set = merged.get(l.userId) ?? new Set<LegacyLearnerStateDataset>();
        for (const d of l.datasets) set.add(d as LegacyLearnerStateDataset);
        merged.set(l.userId, set);
      }
    }
    const confirmed = [...merged.entries()]
      .sort(([a], [b]) => compareLearnerIds(a, b))
      .map(([userId, datasets]) => ({ userId, stateEvidence: canonicalDatasetOrder(datasets) }));
    expect(confirmed).toEqual(golden.confirmedLearners);
  });
});

describe("W3-N1 — owner-side page assembly", () => {
  const u = (n: number) => `${SYNTHETIC_UUID_PREFIX}${n.toString(16).padStart(5, "0")}`;

  it("orders learners in PostgreSQL uuid order (not Java signed-long order) and caps the page at limit", () => {
    const high = "f0000000-0000-4000-8000-000000000001";
    const low = "10000000-0000-4000-8000-000000000001";
    const page = assembleLegacyLearnerStateEvidencePage("planner", [{ userId: high, dataset: "TASKS" }, { userId: low, dataset: "TASKS" }], 1);
    expect(page.learners.map((l) => l.userId)).toEqual([low]);
    expect(page.nextAfterUserId).toBe(low);
  });

  it("sets nextAfterUserId only for a FULL page", () => {
    const rows = [1, 2, 3].map((n) => ({ userId: u(n), dataset: "EXAMS" }));
    expect(assembleLegacyLearnerStateEvidencePage("assessment", rows, 3).nextAfterUserId).toBe(u(3));
    expect(assembleLegacyLearnerStateEvidencePage("assessment", rows, 4).nextAfterUserId).toBeNull();
    expect(assembleLegacyLearnerStateEvidencePage("assessment", [], 4)).toEqual({ owner: "assessment", learners: [], nextAfterUserId: null });
  });

  it("collapses duplicate rows and normalizes label order", () => {
    const page = assembleLegacyLearnerStateEvidencePage(
      "progress",
      [
        { userId: u(1), dataset: "SR_REVIEWS" },
        { userId: u(1), dataset: "USER_TOPIC_PROGRESS" },
        { userId: u(1), dataset: "SR_REVIEWS" },
      ],
      10,
    );
    expect(page.learners).toEqual([{ userId: u(1), datasets: ["USER_TOPIC_PROGRESS", "SR_REVIEWS"] }]);
  });

  it("fails closed on a label that is not the owner's and on a malformed user id", () => {
    expect(() => assembleLegacyLearnerStateEvidencePage("planner", [{ userId: u(1), dataset: "EXAMS" }], 10)).toThrow(/does not belong/);
    expect(() => assembleLegacyLearnerStateEvidencePage("planner", [{ userId: "x", dataset: "TASKS" }], 10)).toThrow(/non-UUID/);
  });
});
