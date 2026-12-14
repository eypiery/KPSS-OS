/**
 * @fileoverview W12-C (phase a) — the `gameCore.reserveRealtimeSession` v1 command contract tests
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-5, §4 "W12-C" tests 3, 4, 5).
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
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import {
  GAME_CORE_RESERVE_ANSWER_KEY_FIELDS,
  GAME_CORE_RESERVE_FAILURE_FIELDS,
  GAME_CORE_RESERVE_ITEM_FIELDS,
  GAME_CORE_RESERVE_REALTIME_SESSION_COMMAND,
  GAME_CORE_RESERVE_REALTIME_SESSION_CONTRACT_ID,
  GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES,
  GAME_CORE_RESERVE_REQUEST_FIELDS,
  GAME_CORE_RESERVE_RESPONSE_FIELDS,
  isGameCoreReserveRealtimeSessionFailure,
  isGameCoreReserveRealtimeSessionItem,
  isGameCoreReserveRealtimeSessionRequest,
  isGameCoreReserveRealtimeSessionResponse,
} from "../game-reserve-realtime-session.js";
import { findForbiddenLearnerKeys, QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY } from "../question-delivery.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const RESERVE_REL = "commands/game-core.reserve-realtime-session.v1.json";
const FINALIZE_REL = "commands/game-core.finalize-session.v1.json";

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
type SchemaNode = Record<string, unknown>;
type SchemaDoc = { $id: string; "x-contract"?: Record<string, unknown>; $defs: Record<string, SchemaNode> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;

const id = (rel: string) => `${BASE}${rel}`;
const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
const golden = (name: string) => readJson<Golden>(path.join(REPO_ROOT, "contracts/conformance", name));

let docs: Map<string, SchemaDoc>;
let ajv: InstanceType<typeof Ajv2020>;
let reserveGolden: Golden;
let v: {
  request: Validate;
  response: Validate;
  failure: Validate;
  finalizeScope: Validate;
};

beforeAll(async () => {
  const reg = await loadRegistry();
  ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc, mod.id);
  docs = new Map(reg.modules.map((m) => [m.id as string, m.doc as SchemaDoc]));
  v = {
    request: ajv.getSchema(`${id(RESERVE_REL)}#/$defs/GameCoreReserveRealtimeSessionRequest`) as Validate,
    response: ajv.getSchema(`${id(RESERVE_REL)}#/$defs/GameCoreReserveRealtimeSessionResponse`) as Validate,
    failure: ajv.getSchema(`${id(RESERVE_REL)}#/$defs/GameCoreReserveRealtimeSessionFailure`) as Validate,
    finalizeScope: ajv.getSchema(`${id(FINALIZE_REL)}#/$defs/GameCoreFinalizeScope`) as Validate,
  };
  reserveGolden = await golden("game-core.reserve-realtime-session.v1.golden.json");
});

describe("W12-C test 4 — gameCore.reserveRealtimeSession v1 schema structure & W11-C scope parity", () => {
  it("declares expected x-contract metadata, closed request without userId, required response fields, and RESERVE_CONFLICT", () => {
    const doc = docs.get(id(RESERVE_REL))!;
    expect(doc["x-contract"]?.name).toBe(GAME_CORE_RESERVE_REALTIME_SESSION_COMMAND);
    expect(doc["x-contract"]?.kind).toBe("command");
    expect(doc["x-contract"]?.version).toBe(1);
    expect(reserveGolden.contract).toBe(GAME_CORE_RESERVE_REALTIME_SESSION_CONTRACT_ID);

    const req = doc.$defs.GameCoreReserveRealtimeSessionRequest!;
    expect(req.additionalProperties).toBe(false);
    expect(Object.keys(req.properties as object)).toEqual(["reserveRequestId", "mode", "scope"]);
    expect(req.required).toEqual(["reserveRequestId", "mode", "scope"]);
    expect(Object.keys(req.properties as object)).not.toContain("userId");

    const res = doc.$defs.GameCoreReserveRealtimeSessionResponse!;
    expect(res.additionalProperties).toBe(false);
    expect(res.required).toEqual(["sessionId", "expiresAt", "mode", "scope", "scopeLabel", "items"]);

    expect(doc.$defs.GameCoreReserveRealtimeSessionFailureCode!.enum).toEqual([
      ...GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES,
    ]);
    expect(GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES).toContain("RESERVE_CONFLICT");
  });

  it("reuses W11-C GameCoreGameMode and GameCoreFinalizeScope by $ref and preserves exact scope parity", () => {
    const doc = docs.get(id(RESERVE_REL))!;
    const reqProps = doc.$defs.GameCoreReserveRealtimeSessionRequest!.properties as Record<string, { $ref?: string }>;
    expect(reqProps.mode?.$ref).toBe(`${id(FINALIZE_REL)}#/$defs/GameCoreGameMode`);
    expect(reqProps.scope?.$ref).toBe(`${id(FINALIZE_REL)}#/$defs/GameCoreFinalizeScope`);

    const scopes = [
      [{ mode: "karisik" }, true],
      [{ mode: "ders", subjectSlug: "tarih" }, true],
      [{ mode: "konu", subjectSlug: "tarih", topicSlug: "tbmm" }, true],
      [{ mode: "karisik", subjectSlug: "tarih" }, false],
      [{ mode: "ders" }, false],
      [{ mode: "ders", subjectSlug: "tarih", topicSlug: "tbmm" }, false],
      [{ mode: "konu", subjectSlug: "tarih" }, false],
    ] as const;

    for (const [scope, expected] of scopes) {
      expect(v.finalizeScope(scope), JSON.stringify(scope)).toBe(expected);
      expect(
        v.request({
          reserveRequestId: "00000000-0000-4000-8000-0000000c2001",
          mode: "hizli-tur",
          scope,
        }),
        JSON.stringify(scope),
      ).toBe(expected);
    }
  });
});

describe("W12-C test 3 — reserve response item x-visibility: server-only and key-ban BITE", () => {
  it("marks GameCoreReserveRealtimeSessionItem, GameCoreReserveRealtimeSessionAnswerKey, and correctIndex as server-only with clean $ref", () => {
    const doc = docs.get(id(RESERVE_REL))!;
    const itemDef = doc.$defs.GameCoreReserveRealtimeSessionItem!;
    const keyDef = doc.$defs.GameCoreReserveRealtimeSessionAnswerKey!;
    const keyProp = (itemDef.properties as Record<string, SchemaNode>).serverAnswerKey!;
    expect(itemDef["x-visibility"]).toBe("server-only");
    expect(keyDef["x-visibility"]).toBe("server-only");
    expect((keyDef.properties as Record<string, SchemaNode>).correctIndex!["x-visibility"]).toBe("server-only");
    expect(keyProp.$ref).toBe("#/$defs/GameCoreReserveRealtimeSessionAnswerKey");
    expect(keyProp["x-visibility"]).toBeUndefined();

    // Non-serverAnswerKey item fields carry no forbidden learner key
    const itemKeys = Object.keys(itemDef.properties as object).filter((k) => k !== "serverAnswerKey");
    for (const k of itemKeys) {
      expect(k, k).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
    // BITE: serverAnswerKey carries correctIndex which trips the ban
    const resGolden = reserveGolden.validResponses[0].response;
    expect(findForbiddenLearnerKeys(resGolden)).toEqual(["$.items[0].serverAnswerKey.correctIndex"]);
  });
});

describe("W12-C test 5 — reserve golden vectors and TS field parity", () => {
  it("validates every valid golden against Ajv and TS predicates, and rejects every invalid golden", () => {
    for (const g of reserveGolden.validRequests) {
      expect(v.request(g.request), `${g.name}: ${JSON.stringify(v.request.errors)}`).toBe(true);
      expect(isGameCoreReserveRealtimeSessionRequest(g.request), g.name).toBe(true);
    }
    for (const g of reserveGolden.rejectedRequests) {
      expect(v.request(g.request), g.name).toBe(false);
      expect(isGameCoreReserveRealtimeSessionRequest(g.request), g.name).toBe(false);
    }
    for (const g of reserveGolden.validResponses) {
      expect(v.response(g.response), `${g.name}: ${JSON.stringify(v.response.errors)}`).toBe(true);
      expect(isGameCoreReserveRealtimeSessionResponse(g.response), g.name).toBe(true);
      for (const item of g.response.items) {
        expect(isGameCoreReserveRealtimeSessionItem(item), g.name).toBe(true);
      }
    }
    for (const g of reserveGolden.rejectedResponses) {
      expect(v.response(g.response), g.name).toBe(false);
      expect(isGameCoreReserveRealtimeSessionResponse(g.response), g.name).toBe(false);
    }
    for (const g of reserveGolden.validFailures) {
      expect(v.failure(g.failure), `${g.name}: ${JSON.stringify(v.failure.errors)}`).toBe(true);
      expect(isGameCoreReserveRealtimeSessionFailure(g.failure), g.name).toBe(true);
    }
    for (const g of reserveGolden.rejectedFailures) {
      expect(v.failure(g.failure), g.name).toBe(false);
      expect(isGameCoreReserveRealtimeSessionFailure(g.failure), g.name).toBe(false);
    }
  });

  it("TS mirror field lists equal schema declared properties", () => {
    const doc = docs.get(id(RESERVE_REL))!;
    const pairs: Array<[string, readonly string[]]> = [
      ["GameCoreReserveRealtimeSessionRequest", GAME_CORE_RESERVE_REQUEST_FIELDS],
      ["GameCoreReserveRealtimeSessionAnswerKey", GAME_CORE_RESERVE_ANSWER_KEY_FIELDS],
      ["GameCoreReserveRealtimeSessionItem", GAME_CORE_RESERVE_ITEM_FIELDS],
      ["GameCoreReserveRealtimeSessionResponse", GAME_CORE_RESERVE_RESPONSE_FIELDS],
      ["GameCoreReserveRealtimeSessionFailure", GAME_CORE_RESERVE_FAILURE_FIELDS],
    ];
    for (const [defName, fields] of pairs) {
      const node = doc.$defs[defName]!;
      expect(node.additionalProperties, defName).toBe(false);
      expect(Object.keys(node.properties as object), defName).toEqual([...fields]);
    }
  });
});
