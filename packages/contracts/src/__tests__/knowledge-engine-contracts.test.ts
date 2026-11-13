/**
 * @fileoverview W5-C — the Knowledge Engine neutral contracts (WAVE5_EXECUTION_BRIEF §4 "W5-C"; WAVE5_KE_QB_PLAN §2.2 /
 * §2.3): the shared KE vocabulary + published bodies, the Core legacy mutation fact, the Spring ContentVersion event,
 * the authoring snapshot page format and the concept usability query.
 *
 * Pinned here: the five modules are registered, indexed, in the manifest and generated into every target; every KE enum
 * is EXACTLY the Core single source (src/domain/knowledge-engine/shared/{enums,roles}.ts) in its order; the authoring
 * table list is EXACTLY the Core Drizzle KE tables (+ the role mirror) in FK order and each table's key columns are its
 * Drizzle primary / unique key; the operation enum is the closed 28; the closed objects are exactly the pinned ones; and
 * the runtime predicates agree with the compiled JSON Schema on every golden vector (accept) and are at least as strict
 * on every rejected one (`schemaValid` records where JSON Schema itself already refuses).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import * as keSchema from "../../../../src/db/schema/knowledge-engine/index";
import { profiles } from "../../../../src/db/schema/profiles";
import {
  BLOCK_PLANE_VALUES,
  CONCEPT_LIFECYCLE_OP_VALUES,
  KE_STATUS_VALUES,
  KE_SUBJECT_VALUES,
  RESOLUTION_MODE_VALUES,
  REVIEW_OUTCOME_VALUES,
  RFC_STAGE_VALUES,
  VALIDATION_RESULT_KIND_VALUES,
  VOLATILITY_TIER_VALUES,
} from "../../../../src/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "../../../../src/domain/knowledge-engine/shared/roles";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  KE_ARTIFACT_KINDS,
  KE_AUTHORING_OPS,
  KE_AUTHORING_SNAPSHOT_FAILURE_CODES,
  KE_AUTHORING_TABLES,
  KE_AUTHORING_TABLE_KEY_COLUMNS,
  KE_BLOCK_PLANES,
  KE_CONCEPT_LIFECYCLE_OPS,
  KE_CONCEPT_USABILITY_FAILURE_CODES,
  KE_CONCEPT_USABILITY_VERDICTS,
  KE_CONTENT_VERSION_ORIGINS,
  KE_LEGACY_FACT_FAILURE_CODES,
  KE_LEGACY_FACT_MAX_ENVELOPE_BYTES,
  KE_PUBLISHED_AT_SOURCES,
  KE_RESOLUTION_MODES,
  KE_REVIEW_OUTCOMES,
  KE_RFC_STAGES,
  KE_ROLES,
  KE_STATUSES,
  KE_SUBJECTS,
  KE_VALIDATION_RESULT_KINDS,
  KE_VOLATILITY_TIERS,
  classifyKeLegacyFactSequence,
  isKeAuthoringRowKey,
  isKeConceptUsabilityResponseFor,
  isKeGetAuthoringSnapshotRequest,
  isKeGetAuthoringSnapshotResponse,
  isKeGetConceptUsabilityRequest,
  isKeGetConceptUsabilityResponse,
  isKePublishedArtifactBody,
  keAuthoringRowKey,
  keAuthoringSnapshotRequestFailure,
  keConceptUsabilityVerdict,
  keLegacyFactAdmissionFailure,
  keSortIdSet,
  keUtf8ByteLength,
  validateKeContentVersionPublishedEvent,
  validateKeLegacyMutationRecordedEvent,
  type KeAuthoringTable,
} from "../knowledge-engine-contracts.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const MODULES = {
  shared: "shared/knowledge-engine.v1.json",
  fact: "events/knowledge-engine-legacy-mutation-recorded.v1.json",
  published: "events/knowledge-engine-content-version-published.v1.json",
  snapshot: "queries/knowledge-engine.get-authoring-snapshot.v1.json",
  usability: "queries/knowledge-engine.get-concept-usability.v1.json",
} as const;
const id = (rel: string) => `${BASE}${rel}`;
const golden = (name: string) => path.join(REPO_ROOT, "contracts/conformance", name);
const SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
type SchemaDoc = { "x-contract": Record<string, unknown>; $defs: Record<string, Record<string, unknown>> };

const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;

let docs: Record<keyof typeof MODULES, SchemaDoc>;
let v: Record<string, Validate>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let g: Record<string, any>;

beforeAll(async () => {
  const reg = await loadRegistry();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  const get = (rel: string, def: string) => ajv.getSchema(`${id(rel)}#/$defs/${def}`) as Validate;
  v = {
    body: get(MODULES.shared, "KePublishedArtifactBody"),
    fact: get(MODULES.fact, "KeLegacyMutationRecordedEvent"),
    published: get(MODULES.published, "KeContentVersionPublishedEvent"),
    snapshotRequest: get(MODULES.snapshot, "KeGetAuthoringSnapshotRequest"),
    snapshotResponse: get(MODULES.snapshot, "KeGetAuthoringSnapshotResponse"),
    usabilityRequest: get(MODULES.usability, "KeGetConceptUsabilityRequest"),
    usabilityResponse: get(MODULES.usability, "KeGetConceptUsabilityResponse"),
  };
  docs = Object.fromEntries(
    await Promise.all(Object.entries(MODULES).map(async ([k, rel]) => [k, await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, rel))])),
  ) as typeof docs;
  g = {
    hash: await readJson(golden("knowledge-engine.content-hash.v1.golden.json")),
    fact: await readJson(golden("knowledge-engine.legacy-mutation-recorded.v1.golden.json")),
    published: await readJson(golden("knowledge-engine.content-version-published.v1.golden.json")),
    snapshot: await readJson(golden("knowledge-engine.get-authoring-snapshot.v1.golden.json")),
    usability: await readJson(golden("knowledge-engine.get-concept-usability.v1.golden.json")),
  };
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — the five contracts exist, are indexed, generated and current", () => {
  it("every module is registered and covered by the registry", async () => {
    const reg = await loadRegistry();
    for (const rel of Object.values(MODULES)) expect(reg.byId.has(id(rel)), rel).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
  });

  it("index.json references the KE defs the generators must emit", async () => {
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    const expected: Array<[string, string, string]> = [
      ["kePublishedArtifactBody", MODULES.shared, "KePublishedArtifactBody"],
      ["keAuthoringOp", MODULES.shared, "KeAuthoringOp"],
      ["keAuthoringTable", MODULES.shared, "KeAuthoringTable"],
      ["knowledgeEngineRole", MODULES.shared, "KeRole"],
      ["keLegacyMutationRecordedEvent", MODULES.fact, "KeLegacyMutationRecordedEvent"],
      ["keLegacyFactFailureCode", MODULES.fact, "KeLegacyFactFailureCode"],
      ["keContentVersionPublishedEvent", MODULES.published, "KeContentVersionPublishedEvent"],
      ["keGetAuthoringSnapshotRequest", MODULES.snapshot, "KeGetAuthoringSnapshotRequest"],
      ["keGetAuthoringSnapshotResponse", MODULES.snapshot, "KeGetAuthoringSnapshotResponse"],
      ["keAuthoringSnapshotFailureCode", MODULES.snapshot, "KeAuthoringSnapshotFailureCode"],
      ["keGetConceptUsabilityRequest", MODULES.usability, "KeGetConceptUsabilityRequest"],
      ["keGetConceptUsabilityResponse", MODULES.usability, "KeGetConceptUsabilityResponse"],
      ["keConceptUsabilityFailureCode", MODULES.usability, "KeConceptUsabilityFailureCode"],
    ];
    for (const [key, rel, def] of expected) {
      expect(index.properties[key]?.$ref, key).toBe(`${id(rel)}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries each module with its kind, name, version and producer metadata", () => {
    const find = (name: string) => NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === name);
    expect(find("knowledgeEngine.publishedArtifact")).toMatchObject({ kind: "shared", version: 1, schemaId: id(MODULES.shared), milestone: "W5-C" });
    expect(find("knowledge_engine.legacy.mutation_recorded")).toMatchObject({
      kind: "event",
      version: 1,
      eventType: "knowledge_engine.legacy.mutation_recorded",
      envelopeMajor: 1,
      schemaId: id(MODULES.fact),
    });
    expect(find("knowledge_engine.content_version.published")).toMatchObject({
      kind: "event",
      version: 1,
      eventType: "knowledge_engine.content_version.published",
      envelopeMajor: 1,
      schemaId: id(MODULES.published),
    });
    expect(find("knowledgeEngine.getAuthoringSnapshot")).toMatchObject({ kind: "query", version: 1, schemaId: id(MODULES.snapshot) });
    expect(find("knowledgeEngine.getConceptUsability")).toMatchObject({ kind: "query", version: 1, schemaId: id(MODULES.usability) });
    expect(String(find("knowledgeEngine.getAuthoringSnapshot")?.transport)).toMatch(/^NOT BOUND/);
    expect(String(find("knowledgeEngine.getConceptUsability")?.transport)).toMatch(/^NOT BOUND/);
  });

  it("the x-contract producers and aggregate types are the brief's", () => {
    expect(docs.fact["x-contract"]).toMatchObject({ producer: "kpss-core", aggregateType: "knowledge_engine_authoring" });
    expect(docs.published["x-contract"]).toMatchObject({ producer: "platform-knowledge-engine", aggregateType: "knowledge_engine_artifact" });
    expect(docs.fact.$defs.KeLegacyMutationAggregateId.const).toBe("global");
    expect(docs.fact.$defs.KeLegacyMutationAggregateType.const).toBe("knowledge_engine_authoring");
    expect(docs.fact.$defs.KeLegacyMutationProducer.const).toBe("kpss-core");
  });

  it("each event pins its envelope MAJOR to its contract version", () => {
    for (const [doc, def] of [
      [docs.fact, "KeLegacyMutationRecordedEnvelopeVersion"],
      [docs.published, "KeContentVersionPublishedEnvelopeVersion"],
    ] as const) {
      expect(doc.$defs[def].pattern).toBe(`^${doc["x-contract"].version}\\.\\d+\\.\\d+$`);
    }
  });

  it("every generated target is present, current and orphan-free", async () => {
    expect(await auditGenerated(await generateRelative())).toEqual([]);
  });

  it("no new KE schema text carries the Spring-forbidden role-column tokens (brief T2 / C11)", async () => {
    for (const rel of Object.values(MODULES)) {
      const text = await readFile(path.join(SCHEMA_ROOT, rel), "utf8");
      expect(text, rel).not.toContain("ke_role");
      expect(text, rel).not.toContain("keRole");
    }
    const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
    expect(index).not.toMatch(/"keRole"/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — the KE vocabulary is EXACTLY the Core single source", () => {
  const pairs: Array<[string, readonly string[], readonly string[]]> = [
    ["KeStatus", KE_STATUSES, KE_STATUS_VALUES],
    ["KeSubject", KE_SUBJECTS, KE_SUBJECT_VALUES],
    ["KeVolatilityTier", KE_VOLATILITY_TIERS, VOLATILITY_TIER_VALUES],
    ["KeResolutionMode", KE_RESOLUTION_MODES, RESOLUTION_MODE_VALUES],
    ["KeBlockPlane", KE_BLOCK_PLANES, BLOCK_PLANE_VALUES],
    ["KeReviewOutcome", KE_REVIEW_OUTCOMES, REVIEW_OUTCOME_VALUES],
    ["KeValidationResultKind", KE_VALIDATION_RESULT_KINDS, VALIDATION_RESULT_KIND_VALUES],
    ["KeConceptLifecycleOp", KE_CONCEPT_LIFECYCLE_OPS, CONCEPT_LIFECYCLE_OP_VALUES],
    ["KeRfcStage", KE_RFC_STAGES, RFC_STAGE_VALUES],
    ["KeRole", KE_ROLES, ROLE_VALUES],
  ];

  it.each(pairs)("%s: schema enum = runtime constant = Core values, in order", (def, runtime, core) => {
    expect([...runtime]).toEqual([...core]);
    expect(docs.shared.$defs[def].enum).toEqual([...core]);
  });

  it("the Wave-5-only vocabularies equal their schema enums", () => {
    expect(docs.shared.$defs.KeArtifactKind.enum).toEqual([...KE_ARTIFACT_KINDS]);
    expect(docs.shared.$defs.KeContentVersionOrigin.enum).toEqual([...KE_CONTENT_VERSION_ORIGINS]);
    expect(docs.shared.$defs.KePublishedAtSource.enum).toEqual([...KE_PUBLISHED_AT_SOURCES]);
    expect(docs.fact.$defs.KeLegacyFactFailureCode.enum).toEqual([...KE_LEGACY_FACT_FAILURE_CODES]);
    expect(docs.fact.$defs.KeLegacyFactFailureCode.enum).toContain("ENVELOPE_OVERSIZE");
    expect(docs.snapshot.$defs.KeAuthoringSnapshotFailureCode.enum).toEqual([...KE_AUTHORING_SNAPSHOT_FAILURE_CODES]);
    expect(docs.usability.$defs.KeConceptUsabilityVerdict.enum).toEqual([...KE_CONCEPT_USABILITY_VERDICTS]);
    expect(docs.usability.$defs.KeConceptUsabilityFailureCode.enum).toEqual([...KE_CONCEPT_USABILITY_FAILURE_CODES]);
  });

  it("KeAuthoringOp is the CLOSED 28 write paths of brief §1 C6 (no submitForReview, no escalation, no AI op)", () => {
    const expected = [
      ...["create", "add_alias", "rename", "merge", "split", "deprecate", "redirect"].map((o) => `concept.${o}`),
      ...["create", "create_version", "approve_version", "promote_version"].map((o) => `fact_node.${o}`),
      ...["create", "create_version", "promote_update_version"].map((o) => `block.${o}`),
      "lifecycle.transition",
      "page.compose",
      "page.append_block",
      "edge.propose",
      "review.submit_outcome",
      "review.assert_exit",
      "validation.run",
      ...["propose_rfc", "advance_rfc_stage", "record_adr", "grant_exception", "grant_override", "transfer_ownership", "record_audit_log"].map(
        (o) => `governance.${o}`,
      ),
    ];
    expect(expected).toHaveLength(28);
    expect([...KE_AUTHORING_OPS]).toEqual(expected);
    expect(docs.shared.$defs.KeAuthoringOp.enum).toEqual(expected);
    for (const op of KE_AUTHORING_OPS) expect(op).not.toMatch(/submit_for_review|escalat|ai\./);
  });

  it("KeAuthoringTable = the 31 Core Drizzle KE tables + the role mirror, in FK order, with each table's Drizzle key", async () => {
    // W5-D1: the barrel also exports the core-only fact backbone (ke_authoring_fact / ke_authoring_stream); the W5-A
    // manifest classifies those as coreOnlyTables (never mirrored, never authoring tables), so they are excluded here.
    const { coreOnlyTables } = await readJson<{ coreOnlyTables: string[] }>(
      path.join(REPO_ROOT, "services/spring-platform/platform-knowledge-engine/src/test/resources/w5a/ke-mirror-tables.json"),
    );
    expect([...coreOnlyTables].sort()).toEqual(["ke_authoring_fact", "ke_authoring_stream"]);
    const drizzleTables = (Object.values(keSchema) as unknown[])
      .filter((x): x is PgTable => is(x as PgTable, PgTable))
      .filter((t) => !coreOnlyTables.includes(getTableConfig(t).name));
    const configs = new Map(drizzleTables.map((t) => [getTableConfig(t).name, getTableConfig(t)]));
    expect(configs.size).toBe(31);
    expect(docs.shared.$defs.KeAuthoringTable.enum).toEqual(KE_AUTHORING_TABLES);
    expect(KE_AUTHORING_TABLES).toHaveLength(32);
    expect(new Set(KE_AUTHORING_TABLES.filter((t) => t !== "profile_role_assignment"))).toEqual(new Set(configs.keys()));

    for (const [table, keyColumns] of Object.entries(KE_AUTHORING_TABLE_KEY_COLUMNS)) {
      if (table === "profile_role_assignment") continue;
      const cfg = configs.get(table)!;
      const singlePk = cfg.columns.filter((c) => c.primary).map((c) => c.name);
      const compositePk = cfg.primaryKeys.flatMap((pk) => pk.columns.map((c) => c.name));
      const uniques = cfg.uniqueConstraints.map((u) => u.columns.map((c) => c.name));
      const pk = singlePk.length ? singlePk : compositePk;
      if (pk.length) expect([...keyColumns], table).toEqual(pk);
      else expect(uniques, table).toContainEqual([...keyColumns]);
    }

    // FK order: a table appears after every OTHER table it references.
    const order = new Map<string, number>(KE_AUTHORING_TABLES.map((t, i) => [t, i]));
    for (const [table, cfg] of configs) {
      for (const fk of cfg.foreignKeys) {
        const target = getTableConfig(fk.reference().foreignTable).name;
        if (target === table) continue; // block.supports_ref: resolved by the importer
        expect(order.get(target)!, `${table} -> ${target}`).toBeLessThan(order.get(table)!);
      }
    }
  });

  it("the role mirror is sourced from the single Core profiles KE-role column and carries only {user_id, role}", () => {
    const cols = getTableConfig(profiles).columns.map((c) => c.name);
    expect(cols).toContain("ke_role");
    expect(KE_AUTHORING_TABLE_KEY_COLUMNS.profile_role_assignment).toEqual(["user_id"]);
    const page = g.snapshot.pages.find((p: { name: string }) => p.name === "last-page-role-mirror").page;
    for (const row of page.rows) expect(Object.keys(row).sort()).toEqual(["role", "user_id"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — closed objects and body rules", () => {
  it("exactly the content-hashed bodies, their composition rows and the ContentVersion payload are CLOSED", () => {
    const closed = (doc: SchemaDoc) => Object.entries(doc.$defs).filter(([, d]) => "additionalProperties" in d).map(([n, d]) => `${n}=${String(d.additionalProperties)}`);
    expect(closed(docs.shared).sort()).toEqual(
      [
        "KePublishedBlockBody=false",
        "KePublishedBlockFactRef=false",
        "KePublishedConceptBody=false",
        "KePublishedFactNodeBody=false",
        "KePublishedPageBlock=false",
        "KePublishedPageBody=false",
      ].sort(),
    );
    expect(closed(docs.published)).toEqual(["KeContentVersionPublishedPayload=false"]);
    expect(closed(docs.fact)).toEqual([]);
    expect(closed(docs.snapshot)).toEqual([]);
    expect(closed(docs.usability)).toEqual([]);
  });

  it("every body field is required and the union lists exactly the four kinds", () => {
    for (const def of ["KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedBlockBody", "KePublishedPageBody"]) {
      const d = docs.shared.$defs[def] as { properties: Record<string, unknown>; required: string[] };
      expect(d.required.sort(), def).toEqual(Object.keys(d.properties).sort());
    }
    const union = docs.shared.$defs.KePublishedArtifactBody as { oneOf: Array<{ $ref: string }>; properties: Record<string, unknown> };
    expect(union.oneOf.map((b) => b.$ref)).toEqual(
      ["KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedBlockBody", "KePublishedPageBody"].map((n) => `#/$defs/${n}`),
    );
    const branchKeys = new Set(
      ["KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedBlockBody", "KePublishedPageBody"].flatMap((n) =>
        Object.keys((docs.shared.$defs[n] as { properties: Record<string, unknown> }).properties),
      ),
    );
    expect(new Set(Object.keys(union.properties))).toEqual(branchKeys);
  });

  it("no body carries a timestamp, owner, status or row-internal field", () => {
    for (const def of ["KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedBlockBody", "KePublishedPageBody"]) {
      for (const key of Object.keys((docs.shared.$defs[def] as { properties: Record<string, unknown> }).properties)) {
        expect(key, def).not.toMatch(/At$|_at$|[Oo]wner|[Ss]tatus|createdBy|position|seq/);
      }
    }
  });

  it("every golden body is accepted by schema and predicate; every rejected body by the predicate, by the schema exactly when `schemaValid` is false", () => {
    for (const b of g.hash.bodies) {
      expect(v.body(b.body), `${b.name}: ${JSON.stringify(v.body.errors)}`).toBe(true);
      expect(isKePublishedArtifactBody(b.body), b.name).toBe(true);
    }
    for (const r of g.hash.rejectedBodies) {
      expect(isKePublishedArtifactBody(r.body), r.name).toBe(false);
      expect(v.body(r.body), r.name).toBe(r.schemaValid);
    }
  });

  it("keSortIdSet sorts by lowercase UUID text and refuses duplicates or non-canonical ids", () => {
    const a = `${SYNTHETIC_UUID_PREFIX}c0002`;
    const b = `${SYNTHETIC_UUID_PREFIX}c0001`;
    expect(keSortIdSet([a, b])).toEqual([b, a]);
    expect(() => keSortIdSet([a, a])).toThrow(/duplicate/);
    expect(() => keSortIdSet([a.toUpperCase()])).toThrow(/lowercase/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — legacy mutation fact", () => {
  it("every golden fact is valid for schema, predicate and producer admission", () => {
    for (const vec of g.fact.vectors) {
      expect(vec.event.eventId.startsWith(SYNTHETIC_UUID_PREFIX), vec.name).toBe(true);
      expect(v.fact(vec.event), `${vec.name}: ${JSON.stringify(v.fact.errors)}`).toBe(true);
      expect(validateKeLegacyMutationRecordedEvent(vec.event), vec.name).toBe(true);
      expect(keLegacyFactAdmissionFailure(vec.event), vec.name).toBeNull();
    }
    expect(g.fact.vectors.map((x: { event: { aggregateVersion: number } }) => x.event.aggregateVersion)).toEqual([1, 2, 3, 4]);
  });

  it("each effect key is the canonical identity of its post-state row", () => {
    for (const vec of g.fact.vectors) {
      vec.event.payload.effects.forEach((e: { table: KeAuthoringTable; key: string; postStateHash: string | null }, i: number) => {
        const row = vec.postStateRows[i];
        expect(row.table).toBe(e.table);
        expect(row.key).toBe(e.key);
        expect(isKeAuthoringRowKey(e.table, e.key)).toBe(true);
        if (row.row !== null) expect(keAuthoringRowKey(e.table, row.row)).toBe(e.key);
        expect(e.postStateHash === null).toBe(row.row === null);
      });
    }
  });

  it("every rejected fact earns its exact admission failure; JSON Schema refuses it exactly when `schemaValid` is false", () => {
    for (const r of g.fact.rejected) {
      expect(keLegacyFactAdmissionFailure(r.event), r.name).toBe(r.expected);
      expect(validateKeLegacyMutationRecordedEvent(r.event), r.name).toBe(false);
      expect(v.fact(r.event), r.name).toBe(r.schemaValid);
    }
  });

  it("ENVELOPE_OVERSIZE: the producer check is the UTF-8 byte length of JSON.stringify(envelope) against 262 144", () => {
    expect(KE_LEGACY_FACT_MAX_ENVELOPE_BYTES).toBe(g.fact.maxEnvelopeBytes);
    const base = g.fact.vectors.find((x: { name: string }) => x.name === g.fact.oversize.base).event;
    const big = structuredClone(base);
    big.payload.input.padding = g.fact.oversize.pad.char.repeat(g.fact.oversize.pad.length);
    expect(v.fact(big)).toBe(g.fact.oversize.schemaValid);
    expect(keLegacyFactAdmissionFailure(big)).toBe(g.fact.oversize.expected);

    // exactly at the limit is admissible, one byte above is not (multi-byte characters count as bytes, not code units)
    const probe = structuredClone(base);
    probe.payload.input.padding = "";
    const room = KE_LEGACY_FACT_MAX_ENVELOPE_BYTES - keUtf8ByteLength(JSON.stringify(probe));
    probe.payload.input.padding = "ğ".repeat(Math.floor(room / 2)) + (room % 2 ? "x" : "");
    expect(keUtf8ByteLength(JSON.stringify(probe))).toBe(KE_LEGACY_FACT_MAX_ENVELOPE_BYTES);
    expect(keLegacyFactAdmissionFailure(probe)).toBeNull();
    probe.payload.input.padding += "x";
    expect(keLegacyFactAdmissionFailure(probe)).toBe("ENVELOPE_OVERSIZE");
  });

  it("NON_CANONICAL_JSON: a non-finite number or a lone surrogate anywhere in the envelope fails closed first", () => {
    const base = g.fact.vectors[0].event;
    const nan = structuredClone(base);
    nan.payload.input.score = Number.NaN;
    expect(keLegacyFactAdmissionFailure(nan)).toBe("NON_CANONICAL_JSON");
    const surrogate = structuredClone(base);
    surrogate.payload.input.canonicalName = "\ud800";
    expect(keLegacyFactAdmissionFailure(surrogate)).toBe("NON_CANONICAL_JSON");
  });

  it("the consumer's strict-order decision matches every sequence vector", () => {
    for (const s of g.fact.sequence) {
      expect(
        classifyKeLegacyFactSequence({
          lastApplied: s.lastApplied,
          aggregateVersion: s.aggregateVersion,
          eventId: s.eventId,
          appliedEventIdAt: (seq) => s.applied[String(seq)],
        }),
        s.name,
      ).toBe(s.verdict);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — ContentVersion published event", () => {
  it("every golden event is valid for schema and predicate; its payload never carries a body", () => {
    for (const vec of g.published.vectors) {
      expect(v.published(vec.event), `${vec.name}: ${JSON.stringify(v.published.errors)}`).toBe(true);
      expect(validateKeContentVersionPublishedEvent(vec.event), vec.name).toBe(true);
      expect(Object.keys(vec.event.payload)).not.toContain("body");
      expect(JSON.stringify(vec.event).length).toBeLessThan(16_384 / 4);
    }
  });

  it("every rejected event is refused by the predicate; JSON Schema refuses it exactly when `schemaValid` is false", () => {
    for (const r of g.published.rejected) {
      expect(validateKeContentVersionPublishedEvent(r.event), r.name).toBe(false);
      expect(v.published(r.event), r.name).toBe(r.schemaValid);
    }
    expect(v.published(g.published.identityMismatch.event)).toBe(true);
    expect(validateKeContentVersionPublishedEvent(g.published.identityMismatch.event)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — authoring snapshot page format", () => {
  it("the golden table order + key columns are exactly the runtime constant", () => {
    expect(g.snapshot.tables).toEqual(Object.entries(KE_AUTHORING_TABLE_KEY_COLUMNS).map(([table, keyColumns]) => ({ table, keyColumns })));
  });

  it("every golden page / request is valid for schema and predicate, and its row keys are canonical", () => {
    for (const p of g.snapshot.pages) {
      expect(v.snapshotResponse(p.page), p.name).toBe(true);
      expect(isKeGetAuthoringSnapshotResponse(p.page), p.name).toBe(true);
      expect(p.page.rows.map((r: Record<string, unknown>) => keAuthoringRowKey(p.page.table, r))).toEqual(p.rowKeys);
    }
    expect(g.snapshot.pages.at(-1).page.nextCursor).toBeNull();
    expect(g.snapshot.pages.at(-1).page.table).toBe(KE_AUTHORING_TABLES.at(-1));
    for (const r of g.snapshot.requests) {
      expect(v.snapshotRequest(r.request), r.name).toBe(true);
      expect(isKeGetAuthoringSnapshotRequest(r.request), r.name).toBe(true);
    }
  });

  it("every rejected request is refused by schema and predicate; every rejected page by the predicate (schema per `schemaValid`)", () => {
    for (const r of g.snapshot.rejectedRequests) {
      expect(v.snapshotRequest(r.request), r.name).toBe(false);
      expect(isKeGetAuthoringSnapshotRequest(r.request), r.name).toBe(false);
    }
    // row shape and key columns are predicate guarantees (row items are an open slot in the schema)
    for (const r of g.snapshot.rejectedResponses) {
      expect(isKeGetAuthoringSnapshotResponse(r.response), r.name).toBe(false);
      expect(v.snapshotResponse(r.response), r.name).toBe(r.schemaValid);
    }
  });

  it("a cursor without a watermark is INVALID_CURSOR before any read", () => {
    for (const f of g.snapshot.failureForRequest) expect(keAuthoringSnapshotRequestFailure(f.request), f.name).toBe(f.failure);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-C — concept usability query", () => {
  it("the golden vector covers every verdict and answers exactly the requested set", () => {
    for (const vec of g.usability.vectors) {
      expect(v.usabilityRequest(vec.request)).toBe(true);
      expect(v.usabilityResponse(vec.response)).toBe(true);
      expect(isKeGetConceptUsabilityRequest(vec.request)).toBe(true);
      expect(isKeGetConceptUsabilityResponse(vec.response)).toBe(true);
      expect(isKeConceptUsabilityResponseFor(vec.request, vec.response)).toBe(true);
      expect(new Set(vec.response.concepts.map((c: { usability: string }) => c.usability))).toEqual(new Set(KE_CONCEPT_USABILITY_VERDICTS));
    }
    const vec = g.usability.vectors[0];
    expect(isKeConceptUsabilityResponseFor({ conceptIds: vec.request.conceptIds.slice(1) }, vec.response)).toBe(false);
  });

  it("the verdict rule is total and matches the schema description", () => {
    expect(keConceptUsabilityVerdict("published", null)).toBe("USABLE");
    expect(keConceptUsabilityVerdict("published", `${SYNTHETIC_UUID_PREFIX}c0001`)).toBe("NOT_USABLE");
    for (const s of KE_STATUSES.filter((x) => x !== "published")) expect(keConceptUsabilityVerdict(s, null)).toBe("NOT_USABLE");
    expect(keConceptUsabilityVerdict(undefined, null)).toBe("UNKNOWN");
  });

  it("every rejected request / response is refused by the predicate; the schema refuses exactly the `schemaValid: false` ones", () => {
    for (const r of g.usability.rejectedRequests) {
      expect(v.usabilityRequest(r.request), r.name).toBe(false);
      expect(isKeGetConceptUsabilityRequest(r.request), r.name).toBe(false);
    }
    for (const r of g.usability.rejectedResponses) {
      expect(isKeGetConceptUsabilityResponse(r.response), r.name).toBe(false);
      expect(v.usabilityResponse(r.response), r.name).toBe(r.schemaValid);
    }
  });
});
