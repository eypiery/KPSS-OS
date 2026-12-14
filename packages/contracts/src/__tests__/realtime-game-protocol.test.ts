/**
 * @fileoverview W12-C (phase a) — the `realtimeGame.protocol` v1 shared contract tests
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-7, §4 "W12-C" tests 1, 2, 3, 5).
 *
 * Compiles Ajv directly from `loadRegistry()` so these tests run cleanly in phase a (before phase b updates
 * `index.json` / `bundle.mjs`) as well as after phase b.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { buildIR } from "../../../../contracts/codegen/ir.mjs";
import { SCHEMA_ROOT, loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { findForbiddenLearnerKeys, QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY } from "../question-delivery.js";
import {
  REALTIME_GAME_ANSWER_MESSAGE_FIELDS,
  REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS,
  REALTIME_GAME_ANSWER_SHAPES,
  REALTIME_GAME_ANSWER_VERDICTS,
  REALTIME_GAME_CHECKPOINT_FIELDS,
  REALTIME_GAME_CHECKPOINT_STATUSES,
  REALTIME_GAME_CLIENT_MESSAGE_TYPES,
  REALTIME_GAME_ERROR_MESSAGE_FIELDS,
  REALTIME_GAME_FINALIZE_STATES,
  REALTIME_GAME_FINALIZE_STATUS_MESSAGE_FIELDS,
  REALTIME_GAME_HELLO_MESSAGE_FIELDS,
  REALTIME_GAME_HELLO_START_FIELDS,
  REALTIME_GAME_LEAVE_MESSAGE_FIELDS,
  REALTIME_GAME_MAX_MESSAGE_BYTES,
  REALTIME_GAME_PING_MESSAGE_FIELDS,
  REALTIME_GAME_PONG_MESSAGE_FIELDS,
  REALTIME_GAME_QUESTION_ITEM_FIELDS,
  REALTIME_GAME_QUESTION_MESSAGE_FIELDS,
  REALTIME_GAME_RESUME_MESSAGE_FIELDS,
  REALTIME_GAME_SERVER_ITEM_FIELDS,
  REALTIME_GAME_SERVER_MESSAGE_TYPES,
  REALTIME_GAME_TERMINATED_MESSAGE_FIELDS,
  REALTIME_GAME_TERMINATION_OUTCOMES,
  REALTIME_GAME_WELCOME_MESSAGE_FIELDS,
  isRealtimeGameAnswerMessage,
  isRealtimeGameAnswerResultMessage,
  isRealtimeGameCheckpoint,
  isRealtimeGameClientMessage,
  isRealtimeGameErrorMessage,
  isRealtimeGameFinalizeStatusMessage,
  isRealtimeGameHelloMessage,
  isRealtimeGameLeaveMessage,
  isRealtimeGamePingMessage,
  isRealtimeGamePongMessage,
  isRealtimeGameQuestionMessage,
  isRealtimeGameResumeMessage,
  isRealtimeGameServerMessage,
  isRealtimeGameTerminatedMessage,
  isRealtimeGameWelcomeMessage,
} from "../realtime-game-protocol.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const PROTOCOL_REL = "shared/realtime-game-protocol.v1.json";
const RESERVE_REL = "commands/game-core.reserve-realtime-session.v1.json";

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
type SchemaNode = Record<string, unknown>;
type SchemaDoc = { $id: string; "x-contract"?: Record<string, unknown>; $defs: Record<string, SchemaNode> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;

const id = (rel: string) => `${BASE}${rel}`;
const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
const golden = (name: string) => readJson<Golden>(path.join(REPO_ROOT, "contracts/conformance", name));

const FORBIDDEN_KEYWORDS = new Set(["oneOf", "anyOf", "allOf", "not", "if"]);

function findForbiddenCombinators(node: unknown, where = "$", hits: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((item, idx) => findForbiddenCombinators(item, `${where}[${idx}]`, hits));
    return hits;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (FORBIDDEN_KEYWORDS.has(k)) hits.push(`${where}.${k}`);
      findForbiddenCombinators(v, `${where}.${k}`, hits);
    }
  }
  return hits;
}

const JAVA_KOTLIN_GO_RESERVED = new Set(
  (
    "abstract assert boolean break byte case catch char class const continue default do double else enum extends final " +
    "finally float for goto if implements import instanceof int interface long native new package private protected public " +
    "return short static strictfp super switch synchronized this throw throws transient try void volatile while true false " +
    "null var yield record sealed permits as fun in is object typealias typeof val when chan defer fallthrough func go map nil range select struct type iota any"
  ).split(/\s+/),
);

let docs: Map<string, SchemaDoc>;
let ajv: InstanceType<typeof Ajv2020>;
let protocolGolden: Golden;
let maxSizeGolden: Golden;

const def = (rel: string, name: string) => ajv.getSchema(`${id(rel)}#/$defs/${name}`) as Validate;

function resolveRef(ref: string, currentId: string): { node: SchemaNode; docId: string } {
  const hash = ref.indexOf("#");
  const docId = ref.startsWith("#") ? currentId : ref.slice(0, hash);
  const name = ref.slice(hash).replace(/^#\/\$defs\//, "");
  const doc = docs.get(docId);
  if (!doc || !doc.$defs[name]) throw new Error(`unresolvable $ref ${ref}`);
  return { node: doc.$defs[name]!, docId };
}

function walkSchema(root: SchemaNode, rootId: string): { names: string[]; open: string[] } {
  const names: string[] = [];
  const open: string[] = [];
  const seen = new Set<SchemaNode>();
  const walk = (node: unknown, docId: string, where: string): void => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return;
    const n = node as SchemaNode;
    if (seen.has(n)) return;
    seen.add(n);
    if (typeof n.$ref === "string") {
      const r = resolveRef(n.$ref, docId);
      walk(r.node, r.docId, `${where}->${n.$ref.replace(/^.*\$defs\//, "")}`);
    }
    const types = Array.isArray(n.type) ? n.type : [n.type];
    if (types.includes("object") || n.properties) {
      if (n.additionalProperties !== false) open.push(where);
    }
    if (n.properties && typeof n.properties === "object") {
      for (const [k, child] of Object.entries(n.properties as Record<string, unknown>)) {
        names.push(`${where}.${k}`);
        walk(child, docId, `${where}.${k}`);
      }
    }
    if (n.items) walk(n.items, docId, `${where}[]`);
  };
  walk(root, rootId, "$");
  return { names, open };
}

const leaf = (p: string) => p.slice(p.lastIndexOf(".") + 1);

function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys((node.properties as Record<string, unknown> | undefined) ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  return out;
}

beforeAll(async () => {
  const reg = await loadRegistry();
  ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc, mod.id);
  docs = new Map(reg.modules.map((m) => [m.id as string, m.doc as SchemaDoc]));
  protocolGolden = await golden("realtime-game.protocol.v1.golden.json");
  maxSizeGolden = await golden("realtime-game.protocol.v1.max-size.golden.json");
});

describe("W12-C test 1 — union-free protocol and per-message const discriminant", () => {
  const MESSAGE_DEFS: Array<[string, string]> = [
    ["RealtimeGameHelloMessage", "hello"],
    ["RealtimeGameResumeMessage", "resume"],
    ["RealtimeGameAnswerMessage", "answer"],
    ["RealtimeGameLeaveMessage", "leave"],
    ["RealtimeGamePingMessage", "ping"],
    ["RealtimeGameWelcomeMessage", "welcome"],
    ["RealtimeGameQuestionMessage", "question"],
    ["RealtimeGameAnswerResultMessage", "answer-result"],
    ["RealtimeGameFinalizeStatusMessage", "finalize-status"],
    ["RealtimeGameTerminatedMessage", "terminated"],
    ["RealtimeGameErrorMessage", "error"],
    ["RealtimeGamePongMessage", "pong"],
  ];

  it("every protocol message $defs declares `type` as an exact `const` and vocabularies match the schema", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    for (const [defName, expectedType] of MESSAGE_DEFS) {
      const msgDef = proto.$defs[defName] as { properties?: Record<string, { type?: string; const?: string }> };
      expect(msgDef, defName).toBeDefined();
      expect(msgDef.properties?.type?.type, defName).toBe("string");
      expect(msgDef.properties?.type?.const, defName).toBe(expectedType);
    }
    expect(proto.$defs.RealtimeGameAnswerShape!.enum).toEqual([...REALTIME_GAME_ANSWER_SHAPES]);
    expect(proto.$defs.RealtimeGameAnswerVerdict!.enum).toEqual([...REALTIME_GAME_ANSWER_VERDICTS]);
    expect(proto.$defs.RealtimeGameFinalizeState!.enum).toEqual([...REALTIME_GAME_FINALIZE_STATES]);
    expect(proto.$defs.RealtimeGameTerminationOutcome!.enum).toEqual([...REALTIME_GAME_TERMINATION_OUTCOMES]);
    expect(proto.$defs.RealtimeGameCheckpointStatus!.enum).toEqual([...REALTIME_GAME_CHECKPOINT_STATUSES]);
    expect(MESSAGE_DEFS.slice(0, 5).map(([, t]) => t)).toEqual([...REALTIME_GAME_CLIENT_MESSAGE_TYPES]);
    expect(MESSAGE_DEFS.slice(5).map(([, t]) => t)).toEqual([...REALTIME_GAME_SERVER_MESSAGE_TYPES]);
  });

  it("recursive walk of BOTH new schema files finds zero oneOf/anyOf/allOf/not/if keywords (with property-level oneOf BITE)", async () => {
    for (const rel of [PROTOCOL_REL, RESERVE_REL]) {
      const raw = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, rel));
      expect(findForbiddenCombinators(raw), rel).toEqual([]);
    }

    // BITE: property-level oneOf passes the IR silently (ir.mjs:347) and MUST be caught by our recursive walk
    const planted = JSON.parse(JSON.stringify(docs.get(id(PROTOCOL_REL)))) as SchemaDoc;
    (planted.$defs.RealtimeGameAnswerMessage!.properties as Record<string, SchemaNode>).choiceIndex = {
      oneOf: [{ type: "integer" }, { type: "null" }],
    };
    expect(findForbiddenCombinators(planted)).toEqual(["$.$defs.RealtimeGameAnswerMessage.properties.choiceIndex.oneOf"]);
  });

  it("BITE: a planted $defs-root union on a scratch copy of the bundle causes buildIR (`contracts:generate`) to throw 'cannot classify'", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    const scratchBundle = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      $id: "https://contracts.kpss-os.dev/schema/scratch.json",
      title: "ScratchBundle",
      type: "object",
      properties: {
        realtimeGameHelloMessage: { $ref: "#/$defs/RealtimeGameHelloMessage" },
      },
      required: ["realtimeGameHelloMessage"],
      $defs: {
        RealtimeGameAnswerShape: proto.$defs.RealtimeGameAnswerShape,
        RealtimeGameHelloMessage: {
          title: "RealtimeGameHelloMessage",
          type: "object",
          additionalProperties: false,
          properties: { type: { type: "string", const: "hello" } },
          required: ["type"],
        },
        RealtimeGameClientUnion: {
          oneOf: [{ $ref: "#/$defs/RealtimeGameHelloMessage" }],
        },
      },
    };
    expect(() => buildIR(scratchBundle)).toThrow(/cannot classify/i);
  });

  it("no W12-C $defs name collides case-insensitively with existing schemas or is a Java/Kotlin/Go reserved word", async () => {
    const reg = await loadRegistry();
    const allNames: string[] = [];
    const w12Names: string[] = [];
    for (const mod of reg.modules) {
      for (const name of Object.keys((mod.doc.$defs as Record<string, unknown> | undefined) ?? {})) {
        allNames.push(name);
        if (mod.relpath === PROTOCOL_REL || mod.relpath === RESERVE_REL) w12Names.push(name);
      }
    }
    expect(w12Names.length).toBeGreaterThanOrEqual(25);
    for (const n of w12Names) {
      expect(allNames.filter((x) => x.toLowerCase() === n.toLowerCase()), n).toEqual([n]);
      expect(JAVA_KOTLIN_GO_RESERVED.has(n) || JAVA_KOTLIN_GO_RESERVED.has(n.toLowerCase()), n).toBe(false);
    }
  });
});

describe("W12-C test 2 — client->server identity & bearer rules (§RT14)", () => {
  const CLIENT_DEFS = [
    "RealtimeGameHelloStart",
    "RealtimeGameHelloMessage",
    "RealtimeGameResumeMessage",
    "RealtimeGameAnswerMessage",
    "RealtimeGameLeaveMessage",
    "RealtimeGamePingMessage",
  ] as const;

  const FORBIDDEN_CLIENT_IDENTITY_KEYS = new Set(["userId", "user_id", "sub", "channel"]);

  it("no client->server $defs has userId, user_id, sub, or channel; hello and resume carry token in body", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    for (const defName of CLIENT_DEFS) {
      const { names, open } = walkSchema(proto.$defs[defName]!, id(PROTOCOL_REL));
      expect(open, defName).toEqual([]);
      for (const n of names) {
        expect(FORBIDDEN_CLIENT_IDENTITY_KEYS.has(leaf(n)), `${defName}${n}`).toBe(false);
      }
    }
    expect(Object.keys(proto.$defs.RealtimeGameHelloMessage!.properties as object)).toContain("token");
    expect(Object.keys(proto.$defs.RealtimeGameResumeMessage!.properties as object)).toContain("token");
  });
});

describe("W12-C test 3 — answer-key ban and x-visibility: server-only", () => {
  const CLIENT_VISIBLE_SERVER_DEFS = [
    "RealtimeGameWelcomeMessage",
    "RealtimeGameQuestionMessage",
    "RealtimeGameAnswerResultMessage",
    "RealtimeGameFinalizeStatusMessage",
    "RealtimeGameTerminatedMessage",
    "RealtimeGameErrorMessage",
    "RealtimeGamePongMessage",
  ] as const;

  it("every client-visible message is closed at every level and has no forbidden learner key at any depth", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    for (const defName of CLIENT_VISIBLE_SERVER_DEFS) {
      const node = proto.$defs[defName]!;
      expect(node["x-visibility"], defName).toBeUndefined();
      const { names, open } = walkSchema(node, id(PROTOCOL_REL));
      expect(open, `${defName} open`).toEqual([]);
      for (const n of names) {
        expect(leaf(n), `${defName}${n}`).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
      }
    }
    // welcome never echoes sub
    expect(Object.keys(proto.$defs.RealtimeGameWelcomeMessage!.properties as object)).not.toContain("sub");
    // answer-result has exact D-W12-7 property set (no correctIndex, correctOptionId, explanation)
    expect(Object.keys(proto.$defs.RealtimeGameAnswerResultMessage!.properties as object)).toEqual([
      "type",
      "itemId",
      "verdict",
      "points",
      "comboAfter",
      "advisory",
    ]);
  });

  it("RealtimeGameCheckpoint and RealtimeGameServerItem are x-visibility: server-only and BITE on the ban", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    expect(proto.$defs.RealtimeGameCheckpoint!["x-visibility"]).toBe("server-only");
    expect(proto.$defs.RealtimeGameServerItem!["x-visibility"]).toBe("server-only");
    const { names, open } = walkSchema(proto.$defs.RealtimeGameCheckpoint!, id(PROTOCOL_REL));
    expect(open).toEqual([]);
    const hits = names.map(leaf).filter((k) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(k));
    expect(hits).toEqual(expect.arrayContaining(["correctIndex", "answers"]));

    for (const cp of protocolGolden.validCheckpoints) {
      expect(findForbiddenLearnerKeys(cp.checkpoint).length, cp.name).toBeGreaterThan(0);
    }
  });

  it("every valid client-visible golden message carries no forbidden learner key", () => {
    for (const g of protocolGolden.validMessages) {
      expect(findForbiddenLearnerKeys(g.message), g.name).toEqual([]);
    }
  });
});

describe("W12-C test 5 — protocol goldens, max-size golden, and field-set parity", () => {
  const PREDICATE_MAP: Record<string, (v: unknown) => boolean> = {
    RealtimeGameHelloMessage: isRealtimeGameHelloMessage,
    RealtimeGameResumeMessage: isRealtimeGameResumeMessage,
    RealtimeGameAnswerMessage: isRealtimeGameAnswerMessage,
    RealtimeGameLeaveMessage: isRealtimeGameLeaveMessage,
    RealtimeGamePingMessage: isRealtimeGamePingMessage,
    RealtimeGameWelcomeMessage: isRealtimeGameWelcomeMessage,
    RealtimeGameQuestionMessage: isRealtimeGameQuestionMessage,
    RealtimeGameAnswerResultMessage: isRealtimeGameAnswerResultMessage,
    RealtimeGameFinalizeStatusMessage: isRealtimeGameFinalizeStatusMessage,
    RealtimeGameTerminatedMessage: isRealtimeGameTerminatedMessage,
    RealtimeGameErrorMessage: isRealtimeGameErrorMessage,
    RealtimeGamePongMessage: isRealtimeGamePongMessage,
  };

  it("every valid golden validates against Ajv AND its TS predicate", () => {
    for (const g of protocolGolden.validMessages) {
      const validate = def(PROTOCOL_REL, g.def);
      expect(validate(g.message), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(PREDICATE_MAP[g.def]!(g.message), g.name).toBe(true);
      if (g.direction === "client-to-server") {
        expect(isRealtimeGameClientMessage(g.message), g.name).toBe(true);
      } else {
        expect(isRealtimeGameServerMessage(g.message), g.name).toBe(true);
      }
    }
    for (const cp of protocolGolden.validCheckpoints) {
      const validate = def(PROTOCOL_REL, "RealtimeGameCheckpoint");
      expect(validate(cp.checkpoint), `${cp.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(isRealtimeGameCheckpoint(cp.checkpoint), cp.name).toBe(true);
    }
  });

  it("every rejected golden fails Ajv AND its TS predicate", () => {
    for (const g of protocolGolden.rejectedMessages) {
      const validate = def(PROTOCOL_REL, g.def);
      expect(validate(g.message), g.name).toBe(false);
      expect(PREDICATE_MAP[g.def]!(g.message), g.name).toBe(false);
    }
  });

  it("max-size golden messages validate and stay strictly under REALTIME_GAME_MAX_MESSAGE_BYTES (32768)", () => {
    expect(maxSizeGolden.maxMessageBytes).toBe(REALTIME_GAME_MAX_MESSAGE_BYTES);
    expect(maxSizeGolden.vectors.length).toBeGreaterThanOrEqual(2);
    for (const vec of maxSizeGolden.vectors) {
      const validate = def(PROTOCOL_REL, vec.def);
      expect(validate(vec.message), `${vec.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(PREDICATE_MAP[vec.def]!(vec.message), vec.name).toBe(true);
      const actualBytes = Buffer.byteLength(JSON.stringify(vec.message), "utf8");
      expect(actualBytes, vec.name).toBe(vec.wireBytes);
      expect(actualBytes, vec.name).toBeLessThanOrEqual(REALTIME_GAME_MAX_MESSAGE_BYTES);
    }
  });

  it("every TS mirror field list matches the schema properties (with BITE)", () => {
    const proto = docs.get(id(PROTOCOL_REL))!;
    const pairs: Array<[string, readonly string[]]> = [
      ["RealtimeGameHelloStart", REALTIME_GAME_HELLO_START_FIELDS],
      ["RealtimeGameHelloMessage", REALTIME_GAME_HELLO_MESSAGE_FIELDS],
      ["RealtimeGameResumeMessage", REALTIME_GAME_RESUME_MESSAGE_FIELDS],
      ["RealtimeGameAnswerMessage", REALTIME_GAME_ANSWER_MESSAGE_FIELDS],
      ["RealtimeGameLeaveMessage", REALTIME_GAME_LEAVE_MESSAGE_FIELDS],
      ["RealtimeGamePingMessage", REALTIME_GAME_PING_MESSAGE_FIELDS],
      ["RealtimeGameWelcomeMessage", REALTIME_GAME_WELCOME_MESSAGE_FIELDS],
      ["RealtimeGameQuestionItem", REALTIME_GAME_QUESTION_ITEM_FIELDS],
      ["RealtimeGameQuestionMessage", REALTIME_GAME_QUESTION_MESSAGE_FIELDS],
      ["RealtimeGameAnswerResultMessage", REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS],
      ["RealtimeGameFinalizeStatusMessage", REALTIME_GAME_FINALIZE_STATUS_MESSAGE_FIELDS],
      ["RealtimeGameTerminatedMessage", REALTIME_GAME_TERMINATED_MESSAGE_FIELDS],
      ["RealtimeGameErrorMessage", REALTIME_GAME_ERROR_MESSAGE_FIELDS],
      ["RealtimeGamePongMessage", REALTIME_GAME_PONG_MESSAGE_FIELDS],
      ["RealtimeGameServerItem", REALTIME_GAME_SERVER_ITEM_FIELDS],
      ["RealtimeGameCheckpoint", REALTIME_GAME_CHECKPOINT_FIELDS],
    ];
    for (const [defName, fields] of pairs) {
      expect(fieldParity(fields, proto.$defs[defName]), defName).toEqual([]);
    }
    const mutated = REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS.map((f) => (f === "verdict" ? "isCorrect" : f));
    expect(fieldParity(mutated, proto.$defs.RealtimeGameAnswerResultMessage)).toEqual([
      "schema-only:verdict",
      "mirror-only:isCorrect",
    ]);
  });
});
