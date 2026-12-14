/**
 * @fileoverview W6-C — the content-delivery generation-store contract (WAVE6_EXECUTION_BRIEF §4 "W6-C"; §2 T1 / T2 / T5 /
 * T8; §1 C8 / C9 / C20; D-W6-13): `contracts/schema/shared/content-delivery.v1.json` and the runtime predicates in
 * `src/content-delivery-contracts.ts`, held to the goldens `contracts/conformance/content-delivery.{manifest,artifacts}.v1`.
 *
 *   (a) registration — the four W6-C modules are registered, covered, indexed, generated and in the manifest;
 *   (b) goldens validate (Ajv, Draft 2020-12) and the predicates agree; extra keys are rejected;
 *   (c) identity — every golden `artifactKey` = sha256(JCS(body)), every `manifestKey` = sha256(JCS(manifest)), every keyed
 *       entry names a golden artifact of its kind and visibility;
 *   (d) D-W6-13 — a `learner_question` or `secure_game_pool` entry with `visibility: "public"` (and every other per-kind
 *       violation) is rejected by the schema AND the predicate;
 *   (e) learner safety — `findForbiddenLearnerKeys` is empty on every public golden body (and the server-only learner
 *       question), the secure pool trips it (bite), and no secure-pool sentinel reaches a public body;
 *   (f) C20 — no event schema says "NOT YET IMPLEMENTED"; the six fixed event schemas and the QB published event are
 *       byte-unchanged apart from description / `x-contract.source` text (pinned digests of the HEAD 970f06c schemas).
 */

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { assertRegistryCoverage, loadRegistry, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import {
  CONTENT_DELIVERY_MANIFEST_VERSION,
  CONTENT_DELIVERY_POINTER_VERSION,
  DELIVERY_ARTIFACT_KINDS,
  DELIVERY_ENTRY_STATUSES,
  DELIVERY_GAME_POOL_ANSWER_SHAPES,
  DELIVERY_GAME_POOL_EXPLANATION_KINDS,
  DELIVERY_KE_PROJECTION_VERSION,
  DELIVERY_MANIFEST_ORIGINS,
  DELIVERY_PUBLIC_ARTIFACT_KINDS,
  DELIVERY_SECURE_ARTIFACT_KINDS,
  DELIVERY_SUBSCRIBED_EVENT_TYPES,
  DELIVERY_VISIBILITIES,
  compareDeliveryManifestEntries,
  deliveryArtifactFolderOf,
  deliveryVisibilityOf,
  isDeliveryCatalogArtifact,
  isDeliveryManifest,
  isDeliveryManifestEntry,
  isDeliveryPointer,
  isDeliverySecureGamePoolArtifact,
  isDeliveryTopicArtifact,
} from "../content-delivery-contracts.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";
import { isKeGetContentVersionDeliveryResponse, isQuestionBankGetLearnerQuestionArtifactResponse } from "../publication-read-contracts.js";
import { findForbiddenLearnerKeys } from "../question-delivery.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const CD = "shared/content-delivery.v1.json";
const W6C_MODULES = [
  "shared/knowledge-engine-delivery.v1.json",
  "shared/content-delivery.v1.json",
  "queries/knowledge-engine.get-content-version-delivery.v1.json",
  "queries/question-bank.get-learner-question-artifact.v1.json",
] as const;

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;
type SchemaDoc = { $id: string; "x-contract"?: Record<string, unknown>; $defs: Record<string, Record<string, unknown>> };

const id = (rel: string) => `${BASE}${rel}`;
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const jcsSha = (v: unknown) => sha256(keCanonicalJson(v));
const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
const golden = (name: string) => readJson<Golden>(path.join(REPO_ROOT, "contracts/conformance", name));

let ajv: InstanceType<typeof Ajv2020>;
let docs: Map<string, SchemaDoc>;
let manifestGolden: Golden;
let artifactsGolden: Golden;
const def = (rel: string, name: string) => ajv.getSchema(`${id(rel)}#/$defs/${name}`) as Validate;

beforeAll(async () => {
  const reg = await loadRegistry();
  ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  docs = new Map(reg.modules.map((m) => [m.id as string, m.doc as SchemaDoc]));
  manifestGolden = await golden("content-delivery.manifest.v1.golden.json");
  artifactsGolden = await golden("content-delivery.artifacts.v1.golden.json");
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C (a) — the four Wave 6 modules are registered, indexed, generated and in the manifest", () => {
  it("every module is registered and covered, MODULE_ORDER holds 78 modules (59 at W6-C) ending with the W6-C queries", async () => {
    const reg = await loadRegistry();
    for (const rel of W6C_MODULES) expect(reg.byId.has(id(rel)), rel).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    // 59 at W6-C; W11-C (WAVE11_EXECUTION_BRIEF §4) added two events and one command (no query), so the W6-C queries stay last.
    // W7-C (WAVE7_EXECUTION_BRIEF §4) added one shared module, five events and one query, the query placed next to the other
    // progress snapshot queries, so the W6-C queries still stay last: 62 -> 69.
    // W8-C (WAVE8_EXECUTION_BRIEF §4) added two events and one query, the query placed next to the planner day snapshot
    // query, so the W6-C queries still stay last: 69 -> 72.
    // W10-C (WAVE10_EXECUTION_BRIEF §4) added one shared module and one query, the query placed next to the learner-home
    // query, so the W6-C queries still stay last: 72 -> 74.
    // W9-C (WAVE9_EXECUTION_BRIEF §4) added two shared modules, one event and one query, the query placed next to the
    // assessment exam snapshot query, so the W6-C queries still stay last: 74 -> 78.
    // W12-C (WAVE12_EXECUTION_BRIEF §4) added one shared module and one command (no query), so the W6-C queries still stay last: 78 -> 80.
    expect(MODULE_ORDER).toHaveLength(80);
    for (const rel of W6C_MODULES) expect(MODULE_ORDER, rel).toContain(rel);
    expect(MODULE_ORDER.slice(-2)).toEqual(W6C_MODULES.slice(2));
  });

  it("every named $def of the four modules is a required aggregate property of index.json (scalar aliases are inlined)", async () => {
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    const isScalarAlias = (d: Record<string, unknown>) => d.type === "string" && !("enum" in d) && !("const" in d);
    for (const rel of W6C_MODULES) {
      for (const [name, d] of Object.entries(docs.get(id(rel))!.$defs)) {
        if (isScalarAlias(d)) {
          expect(name).toBe("DeliverySha256Hex");
          continue;
        }
        const key = name.charAt(0).toLowerCase() + name.slice(1);
        expect(index.properties[key]?.$ref, key).toBe(`${id(rel)}#/$defs/${name}`);
        expect(index.required, key).toContain(key);
      }
    }
  });

  it("the manifest lists the four contracts with their W6-C metadata", () => {
    const expected: Array<[string, string, string]> = [
      ["knowledgeEngine.deliveryProjection", "shared", W6C_MODULES[0]],
      ["contentDelivery.generation", "shared", W6C_MODULES[1]],
      ["knowledgeEngine.getContentVersionDelivery", "query", W6C_MODULES[2]],
      ["questionBank.getLearnerQuestionArtifact", "query", W6C_MODULES[3]],
    ];
    for (const [name, kind, rel] of expected) {
      expect(NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === name), name).toMatchObject({ kind, version: 1, schemaId: id(rel), milestone: "W6-C" });
    }
  });

  it("the generated targets are current (no drift, no orphan)", async () => {
    expect(await auditGenerated(await generateRelative())).toEqual([]);
  });

  it("the runtime constants are exactly the schema vocabularies", () => {
    const d = docs.get(id(CD))!.$defs;
    expect(DELIVERY_ARTIFACT_KINDS).toEqual(d.DeliveryArtifactKind!.enum);
    expect(DELIVERY_VISIBILITIES).toEqual(d.DeliveryVisibility!.enum);
    expect(DELIVERY_MANIFEST_ORIGINS).toEqual(d.DeliveryManifestOrigin!.enum);
    expect(DELIVERY_ENTRY_STATUSES).toEqual(d.DeliveryEntryStatus!.enum);
    expect(DELIVERY_GAME_POOL_ANSWER_SHAPES).toEqual(d.DeliveryGamePoolAnswerShape!.enum);
    expect(DELIVERY_GAME_POOL_EXPLANATION_KINDS).toEqual(d.DeliveryGamePoolExplanationKind!.enum);
    expect(CONTENT_DELIVERY_MANIFEST_VERSION).toBe(d.DeliveryManifestVersion!.const);
    expect(CONTENT_DELIVERY_POINTER_VERSION).toBe(d.DeliveryPointerVersion!.const);
    expect(DELIVERY_SUBSCRIBED_EVENT_TYPES).toEqual((d.DeliveryBackboneCursors!.propertyNames as { enum: string[] }).enum);
    expect(DELIVERY_KE_PROJECTION_VERSION).toBe(docs.get(id(W6C_MODULES[0]))!.$defs.KeDeliveryProjectionVersion!.const);
    expect([...DELIVERY_SECURE_ARTIFACT_KINDS, ...DELIVERY_PUBLIC_ARTIFACT_KINDS].sort()).toEqual([...DELIVERY_ARTIFACT_KINDS].sort());
    for (const k of DELIVERY_SECURE_ARTIFACT_KINDS) expect(deliveryVisibilityOf(k)).toBe("secure");
    for (const k of DELIVERY_PUBLIC_ARTIFACT_KINDS) expect(deliveryVisibilityOf(k)).toBe("public");
    expect(deliveryArtifactFolderOf("secure")).toBe("secure");
    expect(deliveryArtifactFolderOf("public")).toBe("artifacts");
  });

  it("the server-only bodies carry the x-visibility marker and the public ones do not", () => {
    const d = docs.get(id(CD))!.$defs;
    expect(d.DeliverySecureGamePoolArtifact!["x-visibility"]).toBe("server-only");
    expect(d.LearnerQuestionDeliveryArtifact!["x-visibility"]).toBe("server-only");
    for (const name of ["DeliveryCatalogArtifact", "DeliveryTopicArtifact", "KeContentVersionDeliveryArtifact", "DeliveryManifest"]) {
      expect(d[name]!["x-visibility"], name).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C (b, c) — manifest, pointer and artifact goldens validate and are content-addressed", () => {
  it("every golden artifact validates against its def, its predicate agrees, and artifactKey = sha256(JCS(body))", () => {
    const predicates: Record<string, (v: unknown) => boolean> = {
      catalog: isDeliveryCatalogArtifact,
      topic: isDeliveryTopicArtifact,
      secure_game_pool: isDeliverySecureGamePoolArtifact,
      ke_content_version: isKeGetContentVersionDeliveryResponse,
      learner_question: isQuestionBankGetLearnerQuestionArtifactResponse,
    };
    expect(new Set(artifactsGolden.artifacts.map((a: Golden) => a.artifactKind))).toEqual(new Set(DELIVERY_ARTIFACT_KINDS));
    for (const a of artifactsGolden.artifacts) {
      const v = def(CD, artifactsGolden.defs[a.artifactKind]);
      expect(v(a.body), `${a.name}: ${JSON.stringify(v.errors)}`).toBe(true);
      expect(predicates[a.artifactKind]!(a.body), a.name).toBe(true);
      expect(a.artifactKey, a.name).toBe(jcsSha(a.body));
      expect(a.visibility, a.name).toBe(deliveryVisibilityOf(a.artifactKind));
    }
  });

  it("every rejected artifact body is refused by the schema and by the predicate", () => {
    const predicateOf: Record<string, (v: unknown) => boolean> = {
      DeliveryCatalogArtifact: isDeliveryCatalogArtifact,
      DeliveryTopicArtifact: isDeliveryTopicArtifact,
      DeliverySecureGamePoolArtifact: isDeliverySecureGamePoolArtifact,
      KeContentVersionDeliveryArtifact: isKeGetContentVersionDeliveryResponse,
      LearnerQuestionDeliveryArtifact: isQuestionBankGetLearnerQuestionArtifactResponse,
    };
    expect(artifactsGolden.rejected.length).toBeGreaterThanOrEqual(9);
    for (const r of artifactsGolden.rejected) {
      expect(def(CD, r.def)(r.body), r.name).toBe(false);
      expect(predicateOf[r.def]!(r.body), r.name).toBe(false);
    }
  });

  it("every golden manifest validates, its predicate agrees, manifestKey = sha256(JCS(manifest)) and entries are sorted", () => {
    const v = def(CD, "DeliveryManifest");
    for (const m of manifestGolden.manifests) {
      expect(v(m.manifest), `${m.name}: ${JSON.stringify(v.errors)}`).toBe(true);
      expect(isDeliveryManifest(m.manifest), m.name).toBe(true);
      expect(m.manifestKey, m.name).toBe(jcsSha(m.manifest));
      const entries = m.manifest.entries;
      expect([...entries].sort(compareDeliveryManifestEntries), m.name).toEqual(entries);
    }
    const [g0, g1] = manifestGolden.manifests.map((m: Golden) => m.manifest);
    expect(g1.parentManifestKey).toBe(manifestGolden.manifests[0].manifestKey);
    expect(g0.parentManifestKey).toBeNull();
    expect(g0.sources.backbone).toBeNull();
    expect(Object.keys(g1.sources.backbone).sort()).toEqual([...DELIVERY_SUBSCRIBED_EVENT_TYPES].sort());
  });

  it("every keyed manifest entry names a golden artifact of the same kind, key and visibility", () => {
    const byKey = new Map(artifactsGolden.artifacts.map((a: Golden) => [a.artifactKey, a]));
    let keyed = 0;
    for (const m of manifestGolden.manifests) {
      for (const e of m.manifest.entries) {
        expect(isDeliveryManifestEntry(e), JSON.stringify(e)).toBe(true);
        if (e.artifactKey === null) {
          expect(e.status).toBe("HELD");
          continue;
        }
        keyed++;
        const a = byKey.get(e.artifactKey) as Golden;
        expect(a, e.logicalKey).toBeDefined();
        expect([a.artifactKind, a.logicalKey, a.visibility]).toEqual([e.artifactKind, e.logicalKey, e.visibility]);
        if (e.artifactKind === "ke_content_version") {
          expect([e.sourceVersionId, e.sourcePublishSequence, e.sourceContentHash]).toEqual([a.body.contentVersionId, a.body.publishSequence, a.body.contentHash]);
        }
        if (e.artifactKind === "learner_question") {
          expect([e.sourceVersionId, e.sourcePublishSequence, e.sourceContentHash]).toEqual([a.body.questionVersionId, a.body.publishSequence, a.body.contentHash]);
        }
      }
    }
    expect(keyed).toBeGreaterThanOrEqual(10);
  });

  it("every golden pointer validates and names a golden manifest; rollback is pinned", () => {
    const v = def(CD, "DeliveryPointer");
    const keys = new Set(manifestGolden.manifests.map((m: Golden) => m.manifestKey));
    for (const p of manifestGolden.pointers) {
      expect(v(p.pointer), `${p.name}: ${JSON.stringify(v.errors)}`).toBe(true);
      expect(isDeliveryPointer(p.pointer), p.name).toBe(true);
      expect(keys.has(p.pointer.manifestKey), p.name).toBe(true);
    }
    expect(manifestGolden.pointers.find((p: Golden) => p.name === "rollback-to-g0-pinned").pointer.pinned).toBe(true);
  });

  it("every rejected pointer is refused by the schema and the predicate", () => {
    const v = def(CD, "DeliveryPointer");
    for (const p of manifestGolden.rejectedPointers) {
      expect(v(p.pointer), p.name).toBe(false);
      expect(isDeliveryPointer(p.pointer), p.name).toBe(false);
    }
  });

  it("rejected manifests: schema-level ones fail Ajv; order / uniqueness ones pass Ajv but fail the predicate", () => {
    const v = def(CD, "DeliveryManifest");
    for (const m of manifestGolden.rejectedManifests) {
      expect(v(m.manifest), m.name).toBe(m.schemaValid);
      expect(isDeliveryManifest(m.manifest), m.name).toBe(false);
    }
    expect(manifestGolden.rejectedManifests.filter((m: Golden) => m.schemaValid).map((m: Golden) => m.name).sort()).toEqual(["duplicate-entry-key", "unsorted-entries"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C (d) — per-kind entry rules, D-W6-13 secure kinds never public", () => {
  it("a learner_question or secure_game_pool entry with visibility public is rejected (schema + predicate)", () => {
    const v = def(CD, "DeliveryManifestEntry");
    for (const name of ["learner-question-public", "secure-game-pool-public"]) {
      const r = manifestGolden.rejectedEntries.find((e: Golden) => e.name === name);
      expect(r, name).toBeDefined();
      expect(r.entry.visibility).toBe("public");
      expect(v(r.entry), name).toBe(false);
      expect(isDeliveryManifestEntry(r.entry), name).toBe(false);
      // the same entry with the secure visibility is valid — the visibility alone is the defect
      const fixed = { ...r.entry, visibility: "secure" };
      expect(v(fixed), name).toBe(true);
      expect(isDeliveryManifestEntry(fixed), name).toBe(true);
    }
  });

  it("every rejected entry is refused by the schema AND the predicate", () => {
    const v = def(CD, "DeliveryManifestEntry");
    expect(manifestGolden.rejectedEntries.length).toBeGreaterThanOrEqual(20);
    for (const r of manifestGolden.rejectedEntries) {
      expect(v(r.entry), r.name).toBe(false);
      expect(isDeliveryManifestEntry(r.entry), r.name).toBe(false);
    }
  });

  it("logicalKey must equal sourceVersionId for the materialized kinds (predicate rule beyond JSON Schema)", () => {
    const e = manifestGolden.manifests[1].manifest.entries.find((x: Golden) => x.artifactKind === "learner_question" && x.status === "READY");
    const other = "00000000-0000-4000-8000-0000006fffff";
    const drifted = { ...e, logicalKey: other };
    expect(def(CD, "DeliveryManifestEntry")(drifted)).toBe(true);
    expect(isDeliveryManifestEntry(drifted)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C (e) — learner safety of the public golden bodies", () => {
  it("findForbiddenLearnerKeys is empty on every public golden body and on the server-only learner question", () => {
    for (const a of artifactsGolden.artifacts) {
      if (a.artifactKind === "secure_game_pool") continue;
      expect(findForbiddenLearnerKeys(a.body), a.name).toEqual([]);
    }
    for (const m of manifestGolden.manifests) expect(findForbiddenLearnerKeys(m.manifest), m.name).toEqual([]);
  });

  it("the ban BITES: the server-only secure pool trips it (exempt by design), and its sentinels reach no public body", () => {
    const pool = artifactsGolden.artifacts.find((a: Golden) => a.artifactKind === "secure_game_pool");
    const hits = findForbiddenLearnerKeys(pool.body).map((p) => p.slice(p.lastIndexOf(".") + 1));
    expect(new Set(hits)).toEqual(new Set(["correct", "distractors", "explanation"]));
    const sentinels: string[] = artifactsGolden.securePoolSentinels;
    expect(sentinels.every((s) => JSON.stringify(pool.body).includes(s))).toBe(true);
    for (const a of artifactsGolden.artifacts) {
      if (a.visibility !== "public") continue;
      const text = JSON.stringify(a.body);
      for (const s of sentinels) expect(text.includes(s), `${a.name} ${s}`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C (f) — C20: event x-contract.source truthful, payload shapes unchanged", () => {
  const strip = (n: unknown): unknown =>
    Array.isArray(n)
      ? n.map(strip)
      : n && typeof n === "object"
        ? Object.fromEntries(
            Object.entries(n as Record<string, unknown>)
              .filter(([k, v]) => !(k === "description" && typeof v === "string"))
              .map(([k, v]) => [k, strip(v)]),
          )
        : n;
  /** sha256(JCS(schema without string `description` members and without `x-contract.source`)) at HEAD 970f06c. */
  const SHAPE_DIGESTS: Record<string, string> = {
    "account-status-changed": "afba538f9bf306c30980458547d6a6ba7dd861dc11786873369da5936e502882",
    "curriculum-version-published": "8ee21851c6d996cc3861a0f7ed7b3de7d227c6f8e570b697eca53b780c6a6d5f",
    "exam-version-published": "502fa1cf64744f82237a2ae47f2fb8a947efeed3424b44b88630acf8d0263c1e",
    "knowledge-engine-content-version-published": "191224b09c12a49d2bc5af3ab85ac713a4106b58644b8414a573a510288ea9da",
    "knowledge-engine-legacy-mutation-recorded": "47bb52c7563b578a79a3057903f5b088bdee3ce248410cf15aed603d9107802f",
    "preparation-created": "56ea27df532bb4f4fdfb137baa1d059678ed3f8d6de583118641f4da8043fa61",
    "question-bank-question-version-published": "9e207e49801d5e374a7159deb3d59695415f8dd86b81e7f07aaafcd858442005",
  };

  it("no file of contracts/schema/events/ contains NOT YET IMPLEMENTED", async () => {
    const dir = path.join(SCHEMA_ROOT, "events");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(18);
    for (const f of files) expect(await readFile(path.join(dir, f), "utf8"), f).not.toMatch(/NOT YET IMPLEMENTED/);
  });

  it("the six C20 schemas name their real producer in x-contract.source (IMPLEMENTED, LOCAL / DEV only)", async () => {
    for (const name of Object.keys(SHAPE_DIGESTS).filter((n) => n !== "question-bank-question-version-published")) {
      const doc = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, "events", `${name}.v1.json`));
      expect(String(doc["x-contract"]!.source), name).toMatch(/^IMPLEMENTED \(.*LOCAL \/ DEV only/);
    }
  });

  it("the C20 schemas and both published-event schemas are byte-unchanged apart from description text", async () => {
    for (const [name, digest] of Object.entries(SHAPE_DIGESTS)) {
      const doc = strip(await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, "events", `${name}.v1.json`))) as Record<string, Record<string, unknown>>;
      delete doc["x-contract"]!.source;
      expect(jcsSha(doc), name).toBe(digest);
    }
  });
});
