/**
 * @fileoverview W11-C — the `notification.created` v1 event contract (WAVE11_EXECUTION_BRIEF §4 "W11-C"; D-W11-2,
 * D-W11-12, D-W11-14).
 *
 * Contract-level proofs only: registration and generation, the Ajv-compiled validator of the resolved schema, the
 * golden vectors, the closed `kind` vocabulary and the `params` bounds (test 3), the hand-written predicate
 * parity-locked to the validator, the closed payload field set (with a bite) and the max-size golden (test 6).
 * The producer (Social outbox) is W11-S; relay and consumer are W11-R.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { createEnrichedEventEnvelope } from "../events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  NOTIFICATION_CREATED_AGGREGATE_TYPE,
  NOTIFICATION_CREATED_EVENT_TYPE,
  NOTIFICATION_CREATED_PAYLOAD_FIELDS,
  NOTIFICATION_CREATED_SOCIAL_PRODUCER,
  NOTIFICATION_CREATED_V1_EVENT_VERSION,
  NOTIFICATION_KINDS,
  NOTIFICATION_PARAMS_MAX_ENTRIES,
  NOTIFICATION_PARAM_VALUE_MAX_LENGTH,
  NOTIFICATION_SOURCE_CONTEXTS,
  NOTIFICATION_SOURCE_KEY_MAX_LENGTH,
  hasNotificationCreatedAggregateIdentity,
  isNotificationParams,
  validateNotificationCreatedV1Event,
  type NotificationCreatedV1Event,
} from "../notification-created-events.js";

const MODULE = "events/notification-created.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/notifications.notification-created.v1.golden.json");
const MAX_GOLDEN = path.join(REPO_ROOT, "contracts/conformance/notifications.notification-created.v1.max-size.golden.json");
const MAX_GOLDEN_BYTES = 6144;
/** A 3-byte UTF-8 character (U+20AC). */
const W = "€";

type Json = Record<string, unknown>;
interface SchemaNode {
  enum?: string[];
  const?: string;
  maxProperties?: number;
  properties?: Record<string, SchemaNode>;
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
}
interface MaxGolden {
  maxSerializedBytes: number;
  envelope: Json;
}

let schema: SchemaDoc;
let golden: Golden;
let maxGolden: MaxGolden;
let validate: ReturnType<Awaited<ReturnType<typeof resolveGraph>>["def"]>;
let validateParams: typeof validate;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
  maxGolden = JSON.parse(await readFile(MAX_GOLDEN, "utf8")) as MaxGolden;
  const { def } = await resolveGraph();
  validate = def(MODULE, "NotificationCreatedEvent");
  validateParams = def(MODULE, "NotificationParams");
});

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys(node.properties ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  return out;
}

/** A copy of golden vector #0 with a payload patch. */
function withPayload(patch: Json): Json {
  const e = clone(golden.vectors[0]!.envelope);
  e.payload = { ...(e.payload as Json), ...patch };
  return e;
}

describe("W11-C notification.created v1 — registration", () => {
  it("is registered in the manifest as a v1 event with the closed v1 vocabulary", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("event");
    expect(entry!.eventType).toBe(NOTIFICATION_CREATED_EVENT_TYPE);
    expect(entry!.envelopeMajor).toBe(1);
    expect(entry!.milestone).toBe("W11-C");
    expect(schema["x-contract"].aggregateType).toBe(NOTIFICATION_CREATED_AGGREGATE_TYPE);
    expect(schema["x-contract"].producer).toBe(NOTIFICATION_CREATED_SOCIAL_PRODUCER);
    expect(schema.$defs.NotificationCreatedAggregateType!.const).toBe(NOTIFICATION_CREATED_AGGREGATE_TYPE);
    expect(schema.$defs.NotificationKind!.enum).toEqual([...NOTIFICATION_KINDS]);
    expect(schema.$defs.NotificationSourceContext!.enum).toEqual([...NOTIFICATION_SOURCE_CONTEXTS]);
    expect(schema.$defs.NotificationParams!.maxProperties).toBe(NOTIFICATION_PARAMS_MAX_ENTRIES);
    expect(golden.contract).toBe(NOTIFICATION_CREATED_EVENT_TYPE);
    expect(golden.contractVersion).toBe(1);
  });
});

describe("W11-C notification.created v1 — golden vectors (test 1) and predicate parity", () => {
  it("every valid vector validates against the schema AND the predicate, with the aggregate identity", () => {
    for (const g of golden.vectors) {
      expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(validateNotificationCreatedV1Event(g.envelope), g.name).toBe(true);
      expect(hasNotificationCreatedAggregateIdentity(g.envelope as unknown as NotificationCreatedV1Event), g.name).toBe(true);
    }
  });

  it("every rejected vector is rejected by the schema AND the predicate", () => {
    expect(golden.rejected.length).toBeGreaterThan(10);
    for (const g of golden.rejected) {
      expect(validate(g.envelope), g.name).toBe(false);
      expect(validateNotificationCreatedV1Event(g.envelope), g.name).toBe(false);
    }
  });

  it("the strict enriched factory produces a valid event", () => {
    const payload = golden.vectors[0]!.envelope.payload as Json;
    const e = createEnrichedEventEnvelope({
      eventId: "00000000-0000-4000-8000-0000000d3099",
      type: NOTIFICATION_CREATED_EVENT_TYPE,
      version: NOTIFICATION_CREATED_V1_EVENT_VERSION,
      occurredAt: "2026-11-18T10:00:00.000Z",
      traceId: "corr-w11c-2",
      producer: NOTIFICATION_CREATED_SOCIAL_PRODUCER,
      payload,
      aggregateType: NOTIFICATION_CREATED_AGGREGATE_TYPE,
      aggregateId: String(payload.sourceKey),
      correlationId: "corr-w11c-2",
      causationId: null,
    });
    expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
    expect(validateNotificationCreatedV1Event(e)).toBe(true);
  });
});

describe("W11-C notification.created v1 — kind and params rules (test 3)", () => {
  it("the kind enum rejects \"mention\" (and every other unknown kind)", () => {
    for (const kind of ["mention", "social.mention", "SOCIAL.FOLLOW", ""]) {
      const e = withPayload({ kind });
      expect(validate(e), kind).toBe(false);
      expect(validateNotificationCreatedV1Event(e), kind).toBe(false);
    }
    for (const kind of NOTIFICATION_KINDS) expect(validateNotificationCreatedV1Event(withPayload({ kind })), kind).toBe(true);
  });

  it("params with 9 entries or a 129-character value are rejected; 8 entries of 128 characters are accepted", () => {
    const eight = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, W.repeat(NOTIFICATION_PARAM_VALUE_MAX_LENGTH)]));
    const nine = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, "v"]));
    const longValue = { actorName: W.repeat(NOTIFICATION_PARAM_VALUE_MAX_LENGTH + 1) };
    for (const [params, ok] of [
      [eight, true],
      [nine, false],
      [longValue, false],
      [{ ["k".repeat(32)]: "v" }, true],
      [{ ["k".repeat(33)]: "v" }, false],
      [{ "1abc": "v" }, false],
      [{ a: 1 }, false],
    ] as Array<[Json, boolean]>) {
      const label = JSON.stringify(Object.keys(params)).slice(0, 60);
      expect(validateParams(params), label).toBe(ok);
      expect(isNotificationParams(params), label).toBe(ok);
      expect(validate(withPayload({ params })), label).toBe(ok);
      expect(validateNotificationCreatedV1Event(withPayload({ params })), label).toBe(ok);
    }
  });

  it("the source key is bounded at 128 characters (code points, 3-byte characters included)", () => {
    const key = W.repeat(NOTIFICATION_SOURCE_KEY_MAX_LENGTH);
    const ok = { ...withPayload({ sourceKey: key }), aggregateId: key };
    expect(validate(ok)).toBe(true);
    expect(validateNotificationCreatedV1Event(ok)).toBe(true);
    const over = { ...withPayload({ sourceKey: `${key}${W}` }), aggregateId: `${key}${W}` };
    expect(validate(over)).toBe(false);
    expect(validateNotificationCreatedV1Event(over)).toBe(false);
  });
});

describe("W11-C notification.created v1 — TS mirror parity (test 5)", () => {
  it("the payload field list equals the closed schema payload", () => {
    expect(fieldParity(NOTIFICATION_CREATED_PAYLOAD_FIELDS, schema.$defs.NotificationCreatedPayload)).toEqual([]);
  });

  it("BITE: the parity check fails on a mutated copy (a renamed field)", () => {
    const mutated = NOTIFICATION_CREATED_PAYLOAD_FIELDS.map((f) => (f === "recipientUserId" ? "userId" : f));
    expect(fieldParity(mutated, schema.$defs.NotificationCreatedPayload)).toEqual(["schema-only:recipientUserId", "mirror-only:userId"]);
  });
});

describe("W11-C notification.created v1 — max-size golden (test 6)", () => {
  it("validates, every bounded string is at its maximum, and its serialized UTF-8 size is <= 6 144 bytes", () => {
    expect(maxGolden.maxSerializedBytes).toBe(MAX_GOLDEN_BYTES);
    const e = maxGolden.envelope;
    expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
    expect(validateNotificationCreatedV1Event(e)).toBe(true);
    const p = e.payload as { sourceKey: string; params: Record<string, string> };
    expect(p.sourceKey).toBe(W.repeat(128));
    expect(e.aggregateId).toBe(p.sourceKey);
    expect(Object.keys(p.params)).toHaveLength(8);
    for (const [k, val] of Object.entries(p.params)) {
      expect(k.length).toBe(32);
      expect(val).toBe(W.repeat(128));
    }
    for (const k of ["traceId", "correlationId", "causationId", "producer"]) expect(String(e[k]).length, k).toBe(64);
    expect(String(e.version).length).toBe(16);
    expect(String(e.tracestate).length).toBe(512);
    expect(Buffer.byteLength(JSON.stringify(e), "utf8")).toBeLessThanOrEqual(MAX_GOLDEN_BYTES);
  });
});
