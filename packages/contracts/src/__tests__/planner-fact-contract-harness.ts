/**
 * @fileoverview W8-C — the shared contract harness of the two Wave 8 Planner facts (WAVE8_EXECUTION_BRIEF §4 "W8-C").
 * Not a test file itself: `planner-program-day-state-changed-contract.test.ts` and `planner-task-state-changed-contract.test.ts`
 * call {@link describePlannerFactContract} with their module, predicates and field lists, so both facts are proven by
 * ONE set of checks:
 *
 *   (a) registration — manifest entry (event, v1, milestone W8-C, the `learner_planner_facts` stream), MODULE_ORDER,
 *       index.json; `x-contract.source` names the W8-P producer and the off-by-default relay;
 *   (b) golden vectors — every valid vector passes the Ajv-compiled RESOLVED schema AND the hand-written predicate, the
 *       aggregate identity and the row-digest rule; every rejected vector fails schema AND predicate; every
 *       `digestMismatch` vector passes both and fails ONLY the row-digest rule;
 *   (c) T22 sweep — for EVERY legacy field of the payload (classified by walking the schema file, not by a hand list):
 *       empty / unknown codes, -32768 / 32767, `UNREPRESENTABLE` accepted; a 33-code-point code, 32768 / -32769, a
 *       five-digit year, the literals `infinity` / BC and a millisecond-only timestamp rejected — schema AND predicate;
 *   (d) closedness — unknown properties are rejected on the payload and on every nested closed object; TS field lists
 *       equal the closed schema objects (with a bite);
 *   (e) the strict enriched factory round trip;
 *   (f) the max-size golden — <= 8 192 bytes, every bounded field at its maximum, one more code point rejected;
 *   (g) the generated Java payload class is typed (no `Object` slot).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { createEnrichedEventEnvelope } from "../events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { learningCodePointLength } from "../learning-text-digest.js";
import {
  LEARNER_PLANNER_FACTS_AGGREGATE_TYPE,
  PLANNER_FACT_MAX_SERIALIZED_BYTES,
  PLANNER_FACT_PRODUCER,
  PLANNER_FACT_V1_EVENT_VERSION,
  hasPlannerFactAggregateIdentity,
} from "../planner-program-day-state-changed-events.js";

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  pattern?: string;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  const?: unknown;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean | SchemaNode;
}
interface SchemaDoc {
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Array<{ name: string; envelope: Json }>;
  rejected: Array<{ name: string; envelope: Json }>;
  digestMismatch: Array<{ name: string; envelope: Json }>;
}
interface MaxGolden {
  contract: string;
  maxSerializedBytes: number;
  measuredSerializedBytes: number;
  envelope: Json;
}

export interface PlannerFactContractSpec {
  module: string;
  eventType: string;
  /** The schema def prefix, e.g. `PlannerTaskStateChanged`. */
  prefix: string;
  /** Golden file stem, e.g. `planner.task-state-changed.v1`. */
  golden: string;
  payloadFields: readonly string[];
  /** Nested closed objects of the payload: payload key -> [schema def, TS field list, a valid instance]. */
  nested: Record<string, { def: string; fields: readonly string[] }>;
  validate: (event: unknown) => boolean;
  /** The cross-field row-digest rule (`hasPlanner*FactRowDigest`). */
  hasRowDigest: (payload: never) => boolean;
  /** The materializer file W8-P owns, named in `x-contract.source`. */
  producerFile: string;
  mustAccept: readonly string[];
  mustReject: readonly string[];
}

const SHARED = "https://contracts.kpss-os.dev/schema/shared/learning-legacy-values.v1.json#/$defs/";
const TS_PATTERN = "^(?:\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z|UNREPRESENTABLE)$";
const JAVA_DIR = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");

type LegacyClass = "code32" | "key128" | "smallint" | "date" | "timestamp";

/** The T22 class of a payload field, read from the schema file (shared `$ref` or the nullable inline form). */
export function plannerLegacyClass(node: SchemaNode): LegacyClass | null {
  if (node.$ref === `${SHARED}LegacySmallint`) return "smallint";
  if (node.$ref === `${SHARED}LegacyDate`) return "date";
  if (node.$ref === `${SHARED}LegacyTimestamp`) return "timestamp";
  if (node.pattern === TS_PATTERN) return "timestamp";
  if (node.minimum === -32768 && node.maximum === 32767) return "smallint";
  if (node.maxLength === 32) return "code32";
  if (node.maxLength === 128) return "key128";
  return null;
}

/** Accepted / rejected values of each T22 class (T22 a-c; the brief's §4 W8-C test "T22 tokens accepted"). */
export const PLANNER_T22_VECTORS: Record<LegacyClass, [unknown[], unknown[]]> = {
  code32: [["", "bilinmeyen-kod", "ç".repeat(32), "𝕏".repeat(32)], ["ç".repeat(33), null, 1]],
  key128: [["", "k".repeat(128), "𝕏".repeat(128)], ["k".repeat(129), 7]],
  smallint: [[-32768, -5, 0, 83, 32767], [32768, -32769, 1.5, "7"]],
  date: [["UNREPRESENTABLE", "0001-01-01", "9999-12-31"], ["10000-01-01", "infinity", "-infinity", "0044-03-15 BC", "2026-07-20T00:00:00.000000Z", "unrepresentable", null]],
  timestamp: [
    ["UNREPRESENTABLE", "0001-01-01T00:00:00.000000Z", "9999-12-31T23:59:59.999999Z"],
    ["10000-01-01T00:00:00.000000Z", "infinity", "2026-07-20T09:30:00.123Z", "2026-07-20T09:30:00Z", "2026-07-20 09:30:00.123456+00"],
  ],
};

function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys(node.properties ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  if (JSON.stringify([...(node.required ?? [])].sort()) !== JSON.stringify([...declared].sort())) out.push("not-every-field-required");
  return out;
}

function withPayload(envelope: Json, field: string, value: unknown): Json {
  const e = structuredClone(envelope);
  (e.payload as Json)[field] = value;
  return e;
}

export function describePlannerFactContract(spec: PlannerFactContractSpec): void {
  let schema: SchemaDoc;
  let golden: Golden;
  let maxGolden: MaxGolden;
  let validate: ReturnType<Awaited<ReturnType<typeof resolveGraph>>["def"]>;
  let liveVector: Json;

  beforeAll(async () => {
    schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, spec.module), "utf8")) as SchemaDoc;
    golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", `${spec.golden}.golden.json`), "utf8")) as Golden;
    maxGolden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", `${spec.golden}.max-size.golden.json`), "utf8")) as MaxGolden;
    validate = (await resolveGraph()).def(spec.module, `${spec.prefix}Event`);
    liveVector = golden.vectors[0]!.envelope;
  });

  describe(`W8-C ${spec.eventType} v1 — (a) registration`, () => {
    it("is a v1 event of the learner_planner_facts stream in the manifest, MODULE_ORDER and index.json", async () => {
      const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === spec.module);
      expect(entry).toBeDefined();
      expect(entry!.kind).toBe("event");
      expect(entry!.eventType).toBe(spec.eventType);
      expect(entry!.version).toBe(1);
      expect(entry!.envelopeMajor).toBe(1);
      expect(entry!.milestone).toBe("W8-C");
      expect(schema["x-contract"].aggregateType).toBe(LEARNER_PLANNER_FACTS_AGGREGATE_TYPE);
      expect(schema["x-contract"].producer).toBe(PLANNER_FACT_PRODUCER);
      expect(schema.$defs[`${spec.prefix}EventType`]!.const).toBe(spec.eventType);
      expect(MODULE_ORDER).toContain(spec.module);
      const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
      expect(index).toContain(`${spec.module}#/$defs/${spec.prefix}Event`);
      expect(golden.contract).toBe(spec.eventType);
      expect(golden.contractVersion).toBe(1);
    });

    it("x-contract.source names the W8-P producer and the off-by-default relay, never a fabricated implementation claim", () => {
      const source = String(schema["x-contract"].source);
      expect(source).toMatch(/^CONTRACT ONLY at W8-C/);
      expect(source).toContain(spec.producerFile);
      expect(source).toContain("PLANNER_PLATFORM_RELAY_ENABLED");
      expect(source).toContain("emitPlannerDayChanges");
      expect(source).not.toMatch(/NOT YET IMPLEMENTED/);
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (b) golden vectors, predicate parity and the row digest`, () => {
    it("every valid vector validates against the schema AND the predicate, with the aggregate identity and its row digest", () => {
      expect(golden.vectors.length).toBeGreaterThanOrEqual(4);
      for (const g of golden.vectors) {
        expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
        expect(spec.validate(g.envelope), g.name).toBe(true);
        expect(hasPlannerFactAggregateIdentity(g.envelope as never), g.name).toBe(true);
        expect(spec.hasRowDigest(g.envelope.payload as never), g.name).toBe(true);
      }
    });

    it("every rejected vector is rejected by the schema AND the predicate", () => {
      expect(golden.rejected.length).toBeGreaterThan(15);
      for (const g of golden.rejected) {
        expect(validate(g.envelope), g.name).toBe(false);
        expect(spec.validate(g.envelope), g.name).toBe(false);
      }
    });

    it("BITE: a digestMismatch vector is schema- and predicate-valid and fails ONLY the row-digest rule", () => {
      expect(golden.digestMismatch.length).toBeGreaterThan(0);
      for (const g of golden.digestMismatch) {
        expect(validate(g.envelope), g.name).toBe(true);
        expect(spec.validate(g.envelope), g.name).toBe(true);
        expect(spec.hasRowDigest(g.envelope.payload as never), g.name).toBe(false);
      }
    });

    it("the golden keeps every vector the brief requires (accepted and rejected by name)", () => {
      const accepted = golden.vectors.map((g) => g.name);
      const rejected = golden.rejected.map((g) => g.name);
      for (const n of spec.mustAccept) expect(accepted, n).toContain(n);
      for (const n of spec.mustReject) expect(rejected, n).toContain(n);
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (c) T22 lossless legacy values, swept over every legacy field of the payload`, () => {
    it("accepts empty / unknown codes, the full SMALLINT range and UNREPRESENTABLE; rejects infinity / BC / five-digit years and every out-of-domain value", () => {
      const props = schema.$defs[`${spec.prefix}Payload`]!.properties!;
      const swept: Record<LegacyClass, number> = { code32: 0, key128: 0, smallint: 0, date: 0, timestamp: 0 };
      for (const [field, node] of Object.entries(props)) {
        const cls = plannerLegacyClass(node);
        if (cls === null) continue;
        swept[cls]++;
        const [accept, reject] = PLANNER_T22_VECTORS[cls];
        for (const v of accept) {
          const e = withPayload(liveVector, field, v);
          if (field === "topicKey") (e.payload as Json).topicKeyOversize = null;
          expect(validate(e), `${field}=${JSON.stringify(v)}: ${JSON.stringify(validate.errors)}`).toBe(true);
          expect(spec.validate(e), `${field}=${JSON.stringify(v)}`).toBe(true);
        }
        for (const v of reject) {
          const e = withPayload(liveVector, field, v);
          expect(validate(e), `${field}=${JSON.stringify(v)}`).toBe(false);
          expect(spec.validate(e), `${field}=${JSON.stringify(v)}`).toBe(false);
        }
      }
      // not vacuous: every payload has open codes, SMALLINTs and timestamps
      expect(swept.code32, "open code fields").toBeGreaterThan(0);
      expect(swept.smallint, "SMALLINT fields").toBeGreaterThan(0);
      expect(swept.timestamp, "timestamp fields").toBeGreaterThan(0);
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (d) closed objects and TS mirror parity`, () => {
    it("unknown properties are rejected on the payload and on every nested closed object", () => {
      const extra = withPayload(liveVector, "preparationId", "00000000-0000-4000-8000-0000008c9001");
      expect(validate(extra)).toBe(false);
      expect(spec.validate(extra)).toBe(false);
      for (const g of golden.vectors) {
        const p = g.envelope.payload as Json;
        for (const [key, v] of Object.entries(p)) {
          if (v === null || typeof v !== "object") continue;
          const e = withPayload(g.envelope, key, { ...(v as Json), smuggled: 1 });
          expect(validate(e), `${g.name}.${key}`).toBe(false);
          expect(spec.validate(e), `${g.name}.${key}`).toBe(false);
        }
      }
    });

    it("the payload and nested field lists equal the closed schema objects (every field required)", () => {
      expect(fieldParity(spec.payloadFields, schema.$defs[`${spec.prefix}Payload`])).toEqual([]);
      for (const [, n] of Object.entries(spec.nested)) expect(fieldParity(n.fields, schema.$defs[n.def]), n.def).toEqual([]);
    });

    it("BITE: the parity check fails on a mutated copy (a renamed and a dropped field)", () => {
      const mutated = [...spec.payloadFields.slice(1), "createdOn"];
      const issues = fieldParity(mutated, schema.$defs[`${spec.prefix}Payload`]);
      expect(issues).toContain(`schema-only:${spec.payloadFields[0]}`);
      expect(issues).toContain("mirror-only:createdOn");
    });

    it("no payload field names a Preparation key (T8: attribution is in-process in Spring)", () => {
      for (const f of Object.keys(schema.$defs[`${spec.prefix}Payload`]!.properties!)) expect(f).not.toMatch(/preparation/i);
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (e) factory round trip`, () => {
    it("createEnrichedEventEnvelope produces a valid fact with a stream position", () => {
      const payload = liveVector.payload as Json;
      const e = createEnrichedEventEnvelope({
        eventId: "00000000-0000-4000-8000-0000008cf099",
        type: spec.eventType,
        version: PLANNER_FACT_V1_EVENT_VERSION,
        occurredAt: "2026-07-20T10:00:00.000Z",
        traceId: "corr-w8c-1",
        producer: PLANNER_FACT_PRODUCER,
        payload,
        aggregateType: LEARNER_PLANNER_FACTS_AGGREGATE_TYPE,
        aggregateId: String(payload.userId),
        aggregateVersion: 42,
        correlationId: "corr-w8c-1",
        causationId: null,
      });
      expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
      expect(spec.validate(e)).toBe(true);
      const withoutVersion = { ...e } as Json;
      delete withoutVersion.aggregateVersion;
      expect(validate(withoutVersion)).toBe(false);
      expect(spec.validate(withoutVersion)).toBe(false);
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (f) max-size golden (every envelope <= 8 192 bytes, T4)`, () => {
    it("validates, every bounded field is at its maximum in 4-byte code points, and the size is <= 8 192 bytes", () => {
      expect(maxGolden.contract).toBe(spec.eventType);
      expect(maxGolden.maxSerializedBytes).toBe(PLANNER_FACT_MAX_SERIALIZED_BYTES);
      const e = maxGolden.envelope;
      expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
      expect(spec.validate(e)).toBe(true);
      expect(spec.hasRowDigest(e.payload as never)).toBe(true);
      const p = e.payload as Json;
      const props = schema.$defs[`${spec.prefix}Payload`]!.properties!;
      for (const [field, node] of Object.entries(props)) {
        const cls = plannerLegacyClass(node);
        const v = p[field];
        if (cls === "code32") expect([learningCodePointLength(String(v)), Buffer.byteLength(String(v))], field).toEqual([32, 128]);
        if (cls === "key128") expect([learningCodePointLength(String(v)), Buffer.byteLength(String(v))], field).toEqual([128, 512]);
        if (cls === "smallint") expect(v, field).toBe(-32768);
        if (cls === "timestamp") expect(v, field).toMatch(/\.\d{6}Z$/);
      }
      for (const k of ["traceId", "correlationId", "causationId", "producer"]) expect(String(e[k]).length, k).toBe(64);
      expect(String(e.version).length).toBe(16);
      expect(String(e.tracestate).length).toBe(512);
      const size = Buffer.byteLength(JSON.stringify(e), "utf8");
      expect(size).toBe(maxGolden.measuredSerializedBytes);
      expect(size).toBeLessThanOrEqual(PLANNER_FACT_MAX_SERIALIZED_BYTES);
    });

    it("one more code point on any bounded code / key or envelope string is rejected", () => {
      const p = maxGolden.envelope.payload as Json;
      const props = schema.$defs[`${spec.prefix}Payload`]!.properties!;
      for (const [field, node] of Object.entries(props)) {
        const cls = plannerLegacyClass(node);
        if (cls !== "code32" && cls !== "key128") continue;
        const over = withPayload(maxGolden.envelope, field, `${String(p[field])}a`);
        expect(validate(over), field).toBe(false);
        expect(spec.validate(over), field).toBe(false);
      }
      for (const k of ["traceId", "correlationId", "causationId", "producer"]) {
        const over = { ...maxGolden.envelope, [k]: `${String(maxGolden.envelope[k])}a` };
        expect(validate(over), k).toBe(false);
        expect(spec.validate(over), k).toBe(false);
      }
    });
  });

  describe(`W8-C ${spec.eventType} v1 — (g) generated Java types (W8-F's Jackson strict validation)`, () => {
    it("the payload and nested classes exist and declare every field with a concrete type, never Object", async () => {
      const payloadSrc = await readFile(path.join(JAVA_DIR, `${spec.prefix}Payload.java`), "utf8");
      for (const f of spec.payloadFields) expect(payloadSrc, f).toMatch(new RegExp(`private \\S+ ${f};`));
      expect(payloadSrc).not.toMatch(/private Object /);
      expect(payloadSrc).toMatch(/private PlannerFactCause cause;/);
      for (const [key, n] of Object.entries(spec.nested)) {
        const src = await readFile(path.join(JAVA_DIR, `${n.def}.java`), "utf8");
        for (const f of n.fields) expect(src, `${n.def}.${f}`).toMatch(new RegExp(`private \\S+ ${f};`));
        expect(src).not.toMatch(/private Object /);
        expect(payloadSrc).toMatch(new RegExp(`private ${n.def} ${key};`));
      }
    });
  });
}
