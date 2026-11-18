/**
 * @fileoverview W7-C — the shared contract harness of the five Wave 7 Learning facts (WAVE7_EXECUTION_BRIEF §4 "W7-C").
 * Not a test file itself: each `<fact>-contract.test.ts` calls {@link describeLearningFactContract} with its module,
 * its hand-written predicates and its field lists, so the five facts are proven by ONE set of checks:
 *
 *   (a) registration — manifest entry (event, v1, milestone W7-C, the stream identity), MODULE_ORDER, index.json;
 *   (b) golden vectors — every valid vector passes the Ajv-compiled RESOLVED schema AND the hand-written predicate (and
 *       the aggregate identity); every rejected vector fails both;
 *   (c) T22 sweep — for EVERY LegacyCode24 / LegacySmallint / LegacyDate / LegacyTimestamp field of the row state (found
 *       by walking the schema file, not by a hand list): empty / unknown codes, -32768 / 32767 and `UNREPRESENTABLE`
 *       accepted; a 25-code-point code, 32768 / -32769, a five-digit year and a millisecond-only timestamp rejected — by
 *       the schema AND the predicate;
 *   (d) TS mirror parity — payload / state field lists equal the closed schema objects, with a bite;
 *   (e) the strict enriched factory round trip;
 *   (f) the max-size golden — <= 6 144 bytes, every bounded code / key at its maximum in 4-byte code points, one more
 *       code point rejected;
 *   (g) the generated Java payload / state classes are typed (no `Object` slot), so W7-F's Jackson strict validation
 *       method applies to every nested object.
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
import {
  LEARNER_LEARNING_FACTS_AGGREGATE_TYPE,
  LEARNING_FACT_MAX_SERIALIZED_BYTES,
  LEARNING_FACT_PRODUCER,
  LEARNING_FACT_V1_EVENT_VERSION,
  hasLearningFactAggregateIdentity,
  learningCodePointLength,
} from "../learning-text-digest.js";

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  pattern?: string;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  const?: unknown;
  enum?: unknown[];
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean | SchemaNode;
  allOf?: SchemaNode[];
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
}
interface MaxGolden {
  contract: string;
  maxSerializedBytes: number;
  measuredSerializedBytes: number;
  envelope: Json;
}

export interface LearningFactContractSpec {
  /** e.g. `events/topic-progress-changed.v1.json`. */
  module: string;
  /** e.g. `topic.progress.changed`. */
  eventType: string;
  /** The schema def prefix, e.g. `TopicProgressChanged`. */
  prefix: string;
  /** The row-state def, e.g. `TopicProgressFactState` (for `sr.review.recorded`: `SrReviewFactReview`). */
  stateDef: string;
  /** The payload key holding the row state (`state`, or `review`). */
  stateKey: "state" | "review";
  /** The golden file stem, e.g. `progress.topic-progress-changed.v1`. */
  golden: string;
  payloadFields: readonly string[];
  stateFields: readonly string[];
  validate: (event: unknown) => boolean;
  /** Golden vector names the brief requires (§4 W7-C tests), so a golden edit cannot silently drop them. */
  mustAccept: readonly string[];
  mustReject: readonly string[];
}

const SHARED = "https://contracts.kpss-os.dev/schema/shared/learning-legacy-values.v1.json#/$defs/";
const TS_PATTERN = "^(?:\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z|UNREPRESENTABLE)$";
const JAVA_DIR = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");

/** The T22 class of a row-state field, read from the schema file (shared `$ref` or the nullable inline form). */
function legacyClass(node: SchemaNode): "code24" | "key128" | "smallint" | "date" | "timestamp" | null {
  if (node.$ref === `${SHARED}LegacyCode24`) return "code24";
  if (node.$ref === `${SHARED}LegacyKey128`) return "key128";
  if (node.$ref === `${SHARED}LegacySmallint`) return "smallint";
  if (node.$ref === `${SHARED}LegacyDate`) return "date";
  if (node.$ref === `${SHARED}LegacyTimestamp`) return "timestamp";
  if (node.pattern === TS_PATTERN) return "timestamp";
  if (node.minimum === -32768 && node.maximum === 32767) return "smallint";
  return null;
}

/** Accepted / rejected values of each T22 class (T22 a-c; the brief's §4 W7-C vectors). */
const T22_VECTORS: Record<"code24" | "key128" | "smallint" | "date" | "timestamp", [unknown[], unknown[]]> = {
  code24: [["", "bilinmeyen-kod", "ç".repeat(24)], ["ç".repeat(25), null, 1]],
  key128: [["", "k".repeat(128)], ["k".repeat(129), null]],
  smallint: [[-32768, -5, 0, 2, 101, 32767], [32768, -32769, 1.5, "7"]],
  date: [["UNREPRESENTABLE", "0001-01-01", "9999-12-31"], ["10000-01-01", "infinity", "-infinity", "2026-11-18T00:00:00.000000Z", "unrepresentable"]],
  timestamp: [
    ["UNREPRESENTABLE", "0001-01-01T00:00:00.000000Z", "9999-12-31T23:59:59.999999Z"],
    ["10000-01-01T00:00:00.000000Z", "2026-11-18T09:30:00.123Z", "2026-11-18T09:30:00Z", "2026-11-18 09:30:00.123456+00"],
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

function withState(envelope: Json, stateKey: string, field: string, value: unknown): Json {
  const e = structuredClone(envelope);
  ((e.payload as Json)[stateKey] as Json)[field] = value;
  return e;
}

export function describeLearningFactContract(spec: LearningFactContractSpec): void {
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

  describe(`W7-C ${spec.eventType} v1 — (a) registration`, () => {
    it("is a v1 event of the learner_learning_facts stream in the manifest, MODULE_ORDER and index.json", async () => {
      const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === spec.module);
      expect(entry).toBeDefined();
      expect(entry!.kind).toBe("event");
      expect(entry!.eventType).toBe(spec.eventType);
      expect(entry!.version).toBe(1);
      expect(entry!.envelopeMajor).toBe(1);
      expect(entry!.milestone).toBe("W7-C");
      expect(schema["x-contract"].aggregateType).toBe(LEARNER_LEARNING_FACTS_AGGREGATE_TYPE);
      expect(schema["x-contract"].producer).toBe(LEARNING_FACT_PRODUCER);
      expect(schema.$defs[`${spec.prefix}EventType`]!.const).toBe(spec.eventType);
      expect(MODULE_ORDER).toContain(spec.module);
      const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
      expect(index).toContain(`${spec.module}#/$defs/${spec.prefix}Event`);
      expect(golden.contract).toBe(spec.eventType);
      expect(golden.contractVersion).toBe(1);
    });

    it("x-contract.source names the W7-P producer and the off-by-default relay, never a fabricated implementation claim", () => {
      const source = String(schema["x-contract"].source);
      expect(source).toMatch(/^CONTRACT ONLY at W7-C/);
      expect(source).toContain("services/progress-api/src/events/materialize-");
      expect(source).toContain("PROGRESS_PLATFORM_RELAY_ENABLED");
      expect(source).not.toMatch(/NOT YET IMPLEMENTED/);
    });
  });

  describe(`W7-C ${spec.eventType} v1 — (b) golden vectors and predicate parity`, () => {
    it("every valid vector validates against the schema AND the predicate, with the aggregate identity", () => {
      expect(golden.vectors.length).toBeGreaterThanOrEqual(4);
      for (const g of golden.vectors) {
        expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
        expect(spec.validate(g.envelope), g.name).toBe(true);
        expect(hasLearningFactAggregateIdentity(g.envelope as never), g.name).toBe(true);
      }
    });

    it("every rejected vector is rejected by the schema AND the predicate", () => {
      expect(golden.rejected.length).toBeGreaterThan(10);
      for (const g of golden.rejected) {
        expect(validate(g.envelope), g.name).toBe(false);
        expect(spec.validate(g.envelope), g.name).toBe(false);
      }
    });

    it("the golden keeps every vector the brief requires (accepted and rejected by name)", () => {
      const accepted = golden.vectors.map((g) => g.name);
      const rejected = golden.rejected.map((g) => g.name);
      for (const n of spec.mustAccept) expect(accepted, n).toContain(n);
      for (const n of spec.mustReject) expect(rejected, n).toContain(n);
    });

    it("the golden covers both arms of the null coupling (a live state and a null state)", () => {
      const states = golden.vectors.map((g) => (g.envelope.payload as Json)[spec.stateKey]);
      expect(states.some((s) => s === null)).toBe(true);
      expect(states.some((s) => s !== null && typeof s === "object")).toBe(true);
    });
  });

  describe(`W7-C ${spec.eventType} v1 — (c) T22 lossless legacy values, swept over every legacy field of the row state`, () => {
    it("accepts empty / unknown codes, the full SMALLINT range and UNREPRESENTABLE; rejects every out-of-domain value", () => {
      const props = schema.$defs[spec.stateDef]!.properties!;
      const classes = Object.entries(props).map(([f, n]) => [f, legacyClass(n)] as const);
      const swept = { code24: 0, key128: 0, smallint: 0, date: 0, timestamp: 0 };
      for (const [field, cls] of classes) {
        if (cls === null) continue;
        swept[cls]++;
        const [accept, reject] = T22_VECTORS[cls];
        for (const v of accept) {
          const e = withState(liveVector, spec.stateKey, field, v);
          expect(validate(e), `${field}=${JSON.stringify(v)}: ${JSON.stringify(validate.errors)}`).toBe(true);
          expect(spec.validate(e), `${field}=${JSON.stringify(v)}`).toBe(true);
        }
        for (const v of reject) {
          const e = withState(liveVector, spec.stateKey, field, v);
          expect(validate(e), `${field}=${JSON.stringify(v)}`).toBe(false);
          expect(spec.validate(e), `${field}=${JSON.stringify(v)}`).toBe(false);
        }
      }
      // the sweep is not vacuous: every row state has timestamps and at least one SMALLINT
      expect(swept.timestamp, "timestamp fields").toBeGreaterThan(0);
      expect(swept.smallint, "SMALLINT fields").toBeGreaterThan(0);
    });
  });

  describe(`W7-C ${spec.eventType} v1 — (d) TS mirror parity`, () => {
    it("the payload and row-state field lists equal the closed schema objects (every field required)", () => {
      expect(fieldParity(spec.payloadFields, schema.$defs[`${spec.prefix}Payload`])).toEqual([]);
      expect(fieldParity(spec.stateFields, schema.$defs[spec.stateDef])).toEqual([]);
    });

    it("BITE: the parity check fails on a mutated copy (a renamed and a dropped field)", () => {
      const mutated = [...spec.stateFields.slice(1), "createdOn"];
      const issues = fieldParity(mutated, schema.$defs[spec.stateDef]);
      expect(issues).toContain(`schema-only:${spec.stateFields[0]}`);
      expect(issues).toContain("mirror-only:createdOn");
    });

    it("the row state is the nullable closed object and the payload couples it with an if/then/else on the discriminant", () => {
      const state = schema.$defs[spec.stateDef]!;
      expect(state.type).toEqual(["object", "null"]);
      expect(state.additionalProperties).toBe(false);
      const payload = schema.$defs[`${spec.prefix}Payload`] as SchemaNode & { if?: unknown; then?: unknown; else?: unknown };
      expect(payload.additionalProperties).toBe(false);
      expect(payload.if && payload.then && payload.else).toBeTruthy();
    });
  });

  describe(`W7-C ${spec.eventType} v1 — (e) factory round trip`, () => {
    it("createEnrichedEventEnvelope produces a valid fact with a stream position", () => {
      const payload = liveVector.payload as Json;
      const e = createEnrichedEventEnvelope({
        eventId: "00000000-0000-4000-8000-00000007c099",
        type: spec.eventType,
        version: LEARNING_FACT_V1_EVENT_VERSION,
        occurredAt: "2026-11-18T10:00:00.000Z",
        traceId: "corr-w7c-1",
        producer: LEARNING_FACT_PRODUCER,
        payload,
        aggregateType: LEARNER_LEARNING_FACTS_AGGREGATE_TYPE,
        aggregateId: String(payload.userId),
        aggregateVersion: 42,
        correlationId: "corr-w7c-1",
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

  describe(`W7-C ${spec.eventType} v1 — (f) max-size golden (<= 6 144 bytes under the 8 192-byte domain_outbox CHECK)`, () => {
    it("validates, every bounded code / key is at its maximum in 4-byte code points, and the size is <= 6 144 bytes", () => {
      expect(maxGolden.contract).toBe(spec.eventType);
      expect(maxGolden.maxSerializedBytes).toBe(LEARNING_FACT_MAX_SERIALIZED_BYTES);
      const e = maxGolden.envelope;
      expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
      expect(spec.validate(e)).toBe(true);
      const state = (e.payload as Json)[spec.stateKey] as Json;
      const props = schema.$defs[spec.stateDef]!.properties!;
      for (const [field, node] of Object.entries(props)) {
        const cls = legacyClass(node);
        const v = state[field];
        if (cls === "code24") expect([learningCodePointLength(String(v)), Buffer.byteLength(String(v))], field).toEqual([24, 96]);
        if (cls === "key128") expect([learningCodePointLength(String(v)), Buffer.byteLength(String(v))], field).toEqual([128, 512]);
        if (cls === "smallint") expect(v, field).toBe(-32768);
        if (v === null) throw new Error(`max-size golden: ${field} is null (every nullable field must be present at its widest)`);
      }
      for (const k of ["traceId", "correlationId", "causationId", "producer"]) expect(String(e[k]).length, k).toBe(64);
      expect(String(e.version).length).toBe(16);
      expect(String(e.tracestate).length).toBe(512);
      const size = Buffer.byteLength(JSON.stringify(e), "utf8");
      expect(size).toBe(maxGolden.measuredSerializedBytes);
      expect(size).toBeLessThanOrEqual(LEARNING_FACT_MAX_SERIALIZED_BYTES);
    });

    it("one more code point on any bounded code / key or envelope string is rejected", () => {
      const state = (maxGolden.envelope.payload as Json)[spec.stateKey] as Json;
      const props = schema.$defs[spec.stateDef]!.properties!;
      for (const [field, node] of Object.entries(props)) {
        const cls = legacyClass(node);
        if (cls !== "code24" && cls !== "key128") continue;
        const over = withState(maxGolden.envelope, spec.stateKey, field, `${String(state[field])}a`);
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

  describe(`W7-C ${spec.eventType} v1 — (g) generated Java types (W7-F's Jackson strict validation)`, () => {
    it("the payload and row-state classes exist and declare every field with a concrete type, never Object", async () => {
      const payloadSrc = await readFile(path.join(JAVA_DIR, `${spec.prefix}Payload.java`), "utf8");
      const stateSrc = await readFile(path.join(JAVA_DIR, `${spec.stateDef}.java`), "utf8");
      for (const f of spec.payloadFields) expect(payloadSrc, f).toMatch(new RegExp(`private \\S+ ${f};`));
      for (const f of spec.stateFields) expect(stateSrc, f).toMatch(new RegExp(`private \\S+ ${f};`));
      expect(payloadSrc).not.toMatch(/private Object /);
      expect(stateSrc).not.toMatch(/private Object /);
      expect(payloadSrc).toMatch(new RegExp(`private ${spec.stateDef} ${spec.stateKey};`));
    });
  });
}
