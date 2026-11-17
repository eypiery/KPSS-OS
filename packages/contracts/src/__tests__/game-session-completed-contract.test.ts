/**
 * @fileoverview W11-C — the `game.session.completed` v1 event contract (WAVE11_EXECUTION_BRIEF §4 "W11-C"; D-W11-12).
 *
 * Contract-level proofs only: registration and generation, the Ajv-compiled validator of the resolved schema, the
 * golden vectors, the hand-written predicate parity-locked to that validator, the closed payload field set (with a
 * bite), the factory round trip and the max-size golden (test 6: <= 6 144 bytes under the 8 192-byte outbox CHECK).
 * The producer (outbox in the finalization transaction) is W11-G; the relay is W11-R.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { EVENT_TYPES, createEnrichedEventEnvelope } from "../events.js";
import {
  GAME_SESSION_COMPLETED_AGGREGATE_TYPE,
  GAME_SESSION_COMPLETED_EVENT_TYPE,
  GAME_SESSION_COMPLETED_MODES,
  GAME_SESSION_COMPLETED_PAYLOAD_FIELDS,
  GAME_SESSION_COMPLETED_PRODUCER,
  GAME_SESSION_COMPLETED_V1_EVENT_VERSION,
  hasGameSessionCompletedAggregateIdentity,
  validateGameSessionCompletedV1Event,
  type GameSessionCompletedV1Event,
} from "../game-session-completed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const MODULE = "events/game-session-completed.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/game-core.session-completed.v1.golden.json");
const MAX_GOLDEN = path.join(REPO_ROOT, "contracts/conformance/game-core.session-completed.v1.max-size.golden.json");
/** Headroom bound of a max-size golden under the 8 192-byte `pg_column_size` outbox CHECK (W7-C precedent). */
const MAX_GOLDEN_BYTES = 6144;

type Json = Record<string, unknown>;
interface SchemaNode {
  enum?: string[];
  const?: string;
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
  contract: string;
  maxSerializedBytes: number;
  envelope: Json;
}

let schema: SchemaDoc;
let golden: Golden;
let maxGolden: MaxGolden;
let validate: ReturnType<Awaited<ReturnType<typeof resolveGraph>>["def"]>;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
  maxGolden = JSON.parse(await readFile(MAX_GOLDEN, "utf8")) as MaxGolden;
  validate = (await resolveGraph()).def(MODULE, "GameSessionCompletedEvent");
});

function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys(node.properties ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  return out;
}

describe("W11-C game.session.completed v1 — registration", () => {
  it("is registered in the manifest as a v1 event on the existing EVENT_TYPES wire name", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("event");
    expect(entry!.eventType).toBe("game.session.completed");
    expect(entry!.envelopeMajor).toBe(1);
    expect(entry!.milestone).toBe("W11-C");
    expect(GAME_SESSION_COMPLETED_EVENT_TYPE).toBe(EVENT_TYPES.GAME_SESSION_COMPLETED);
    expect(schema["x-contract"].aggregateType).toBe(GAME_SESSION_COMPLETED_AGGREGATE_TYPE);
    expect(schema["x-contract"].producer).toBe(GAME_SESSION_COMPLETED_PRODUCER);
    expect(schema.$defs.GameSessionCompletedAggregateType!.const).toBe(GAME_SESSION_COMPLETED_AGGREGATE_TYPE);
    expect(schema.$defs.GameSessionCompletedMode!.enum).toEqual([...GAME_SESSION_COMPLETED_MODES]);
    expect(golden.contract).toBe("game.session.completed");
    expect(golden.contractVersion).toBe(1);
  });
});

describe("W11-C game.session.completed v1 — golden vectors (test 1) and predicate parity", () => {
  it("every valid vector validates against the schema AND the predicate, with the aggregate identity", () => {
    for (const g of golden.vectors) {
      expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(validateGameSessionCompletedV1Event(g.envelope), g.name).toBe(true);
      expect(hasGameSessionCompletedAggregateIdentity(g.envelope as unknown as GameSessionCompletedV1Event), g.name).toBe(true);
    }
  });

  it("every rejected vector is rejected by the schema AND the predicate", () => {
    expect(golden.rejected.length).toBeGreaterThan(5);
    for (const g of golden.rejected) {
      expect(validate(g.envelope), g.name).toBe(false);
      expect(validateGameSessionCompletedV1Event(g.envelope), g.name).toBe(false);
    }
  });

  it("the strict enriched factory produces a valid event", () => {
    const payload = golden.vectors[0]!.envelope.payload as Json;
    const e = createEnrichedEventEnvelope({
      eventId: "00000000-0000-4000-8000-0000000c3099",
      type: GAME_SESSION_COMPLETED_EVENT_TYPE,
      version: GAME_SESSION_COMPLETED_V1_EVENT_VERSION,
      occurredAt: "2026-11-18T10:00:00.000Z",
      traceId: "corr-w11c-1",
      producer: GAME_SESSION_COMPLETED_PRODUCER,
      payload,
      aggregateType: GAME_SESSION_COMPLETED_AGGREGATE_TYPE,
      aggregateId: String(payload.sessionId),
      correlationId: "corr-w11c-1",
      causationId: null,
    });
    expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
    expect(validateGameSessionCompletedV1Event(e)).toBe(true);
  });
});

describe("W11-C game.session.completed v1 — TS mirror parity (test 5)", () => {
  it("the payload field list equals the closed schema payload", () => {
    expect(fieldParity(GAME_SESSION_COMPLETED_PAYLOAD_FIELDS, schema.$defs.GameSessionCompletedPayload)).toEqual([]);
  });

  it("BITE: the parity check fails on a mutated copy (a renamed field)", () => {
    const mutated = GAME_SESSION_COMPLETED_PAYLOAD_FIELDS.map((f) => (f === "finalizationVersion" ? "version" : f));
    expect(fieldParity(mutated, schema.$defs.GameSessionCompletedPayload)).toEqual(["schema-only:finalizationVersion", "mirror-only:version"]);
  });
});

describe("W11-C game.session.completed v1 — max-size golden (test 6)", () => {
  it("validates, and its serialized UTF-8 size is <= 6 144 bytes", () => {
    expect(maxGolden.maxSerializedBytes).toBe(MAX_GOLDEN_BYTES);
    expect(validate(maxGolden.envelope), JSON.stringify(validate.errors)).toBe(true);
    expect(validateGameSessionCompletedV1Event(maxGolden.envelope)).toBe(true);
    const e = maxGolden.envelope;
    // every bounded string is at its maximum (ASCII-only patterns)
    for (const k of ["traceId", "correlationId", "causationId", "producer"]) expect(String(e[k]).length, k).toBe(64);
    expect(String(e.version).length).toBe(16);
    expect(String(e.tracestate).length).toBe(512);
    expect(Buffer.byteLength(JSON.stringify(e), "utf8")).toBeLessThanOrEqual(MAX_GOLDEN_BYTES);
  });

  it("one more character on any bounded string is rejected", () => {
    for (const k of ["traceId", "correlationId", "causationId", "producer"]) {
      const over = { ...maxGolden.envelope, [k]: `${String(maxGolden.envelope[k])}a` };
      expect(validate(over), k).toBe(false);
      expect(validateGameSessionCompletedV1Event(over), k).toBe(false);
    }
    const longVersion = { ...maxGolden.envelope, version: "1.000000000.00000" };
    expect(validate(longVersion)).toBe(false);
    expect(validateGameSessionCompletedV1Event(longVersion)).toBe(false);
  });
});
