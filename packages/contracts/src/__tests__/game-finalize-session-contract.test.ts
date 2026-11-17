/**
 * @fileoverview W11-C — the `gameCore.finalizeSession` v1 command contract (WAVE11_EXECUTION_BRIEF §4 "W11-C";
 * D-W11-12, D-W11-13; §3.4a collision checks).
 *
 * Contract-level proofs only: registration and generation, the ACTUAL Ajv-compiled validators of the resolved schema,
 * the golden vectors (requests, responses, failures, digest vectors), the hand-written predicates parity-locked to
 * those validators, field-set parity with a bite, and the Wave 11 `$defs` collision rules (test 7). The owner
 * behaviour (transaction, dedup, scoring) is proven in services/game-api (W11-G).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER, bundleSchema } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT, assertRegistryCoverage, loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  GAME_CORE_FINALIZE_ANSWER_FIELDS,
  GAME_CORE_FINALIZE_EVIDENCE_FIELDS,
  GAME_CORE_FINALIZE_FAILURE_FIELDS,
  GAME_CORE_FINALIZE_MAX_ANSWERS,
  GAME_CORE_FINALIZE_REQUEST_FIELDS,
  GAME_CORE_FINALIZE_RESPONSE_FIELDS,
  GAME_CORE_FINALIZE_RESULT_FIELDS,
  GAME_CORE_FINALIZE_SCOPE_FIELDS,
  GAME_CORE_FINALIZE_SESSION_COMMAND,
  GAME_CORE_FINALIZE_SESSION_CONTRACT_ID,
  GAME_CORE_FINALIZE_SESSION_FAILURE_CODES,
  GAME_CORE_FINALIZE_SESSION_SOURCES,
  GAME_CORE_FINALIZE_SESSION_STATUSES,
  isGameCoreFinalizeSessionFailure,
  isGameCoreFinalizeSessionRequest,
  isGameCoreFinalizeScope,
  isGameCoreFinalizeSessionResponse,
  toGameCoreFinalizeScope,
} from "../game-finalize-session.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const MODULE = "commands/game-core.finalize-session.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/game-core.finalize-session.v1.golden.json");
/** Every module W11-C adds (the collision rules of test 7 cover all their `$defs`). */
const W11C_MODULES = [MODULE, "events/game-session-completed.v1.json", "events/notification-created.v1.json"];

type Json = Record<string, unknown>;
interface SchemaNode {
  type?: string | string[];
  enum?: string[];
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean | SchemaNode;
}
interface SchemaDoc {
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}
interface Named<K extends string> {
  name: string;
  predicateOnly?: boolean;
  [key: string]: unknown;
  _k?: K;
}
interface Golden {
  contract: string;
  contractVersion: number;
  validRequests: Array<Named<"request"> & { request: Json }>;
  rejectedRequests: Array<Named<"request"> & { request: Json }>;
  digestVectors: Array<{ name: string; evidence: Json; evidenceDigest: string }>;
  validResponses: Array<Named<"response"> & { response: Json }>;
  rejectedResponses: Array<Named<"response"> & { response: Json }>;
  validFailures: Array<Named<"failure"> & { failure: Json }>;
  rejectedFailures: Array<Named<"failure"> & { failure: Json }>;
}

let schema: SchemaDoc;
let golden: Golden;
let v: Awaited<ReturnType<typeof validators>>;

async function validators() {
  const { def } = await resolveGraph();
  return {
    request: def(MODULE, "GameCoreFinalizeSessionRequest"),
    response: def(MODULE, "GameCoreFinalizeSessionResponse"),
    failure: def(MODULE, "GameCoreFinalizeSessionFailure"),
    evidence: def(MODULE, "GameCoreFinalizeEvidence"),
    scope: def(MODULE, "GameCoreFinalizeScope"),
  };
}

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
  v = await validators();
});

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** D-W11-13 digest rule (the `canonicalJson` rule of registration-relay.ts): keys sorted recursively, arrays in order. */
function canonicalJson(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonicalJson).join(",")}]`;
  if (x !== null && typeof x === "object") {
    const o = x as Json;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(x);
}
const digest = (e: unknown) => createHash("sha256").update(canonicalJson(e), "utf8").digest("hex");

/**
 * Field-set parity between a hand-written mirror field list and a resolved closed object `$def`: the mirror must list
 * exactly the schema's declared properties, and the schema object must be closed. Returns the mismatches.
 */
function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys(node.properties ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  return out;
}

const PARITY: Array<[string, readonly string[]]> = [
  ["GameCoreFinalizeSessionRequest", GAME_CORE_FINALIZE_REQUEST_FIELDS],
  ["GameCoreFinalizeEvidence", GAME_CORE_FINALIZE_EVIDENCE_FIELDS],
  ["GameCoreFinalizeEvidenceAnswer", GAME_CORE_FINALIZE_ANSWER_FIELDS],
  ["GameCoreFinalizeSessionResponse", GAME_CORE_FINALIZE_RESPONSE_FIELDS],
  ["GameCoreFinalizeResult", GAME_CORE_FINALIZE_RESULT_FIELDS],
  ["GameCoreFinalizeScope", GAME_CORE_FINALIZE_SCOPE_FIELDS],
  ["GameCoreFinalizeSessionFailure", GAME_CORE_FINALIZE_FAILURE_FIELDS],
];

describe("W11-C gameCore.finalizeSession v1 — registration and generation", () => {
  it("is registered, reachable from index.json, ordered in the bundle and listed in the generated manifest", async () => {
    const registry = await loadRegistry();
    assertRegistryCoverage(registry);
    for (const m of W11C_MODULES) expect(MODULE_ORDER, m).toContain(m);
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("command");
    expect(entry!.name).toBe(GAME_CORE_FINALIZE_SESSION_COMMAND);
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W11-C");
    expect(entry!.transport).toContain("GAME_FINALIZE_COMMAND_ENABLED=1");
    expect(entry!.transport).toContain("GAME_SERVICE_AUTH_CALLERS_JSON");
    expect(golden.contract).toBe(GAME_CORE_FINALIZE_SESSION_CONTRACT_ID);
    expect(golden.contractVersion).toBe(1);
  });

  it("the runtime vocabularies equal the schema enums", () => {
    expect(schema.$defs.GameCoreFinalizeSessionSource!.enum).toEqual([...GAME_CORE_FINALIZE_SESSION_SOURCES]);
    expect(schema.$defs.GameCoreFinalizeSessionStatus!.enum).toEqual([...GAME_CORE_FINALIZE_SESSION_STATUSES]);
    expect(schema.$defs.GameCoreFinalizeSessionFailureCode!.enum).toEqual([...GAME_CORE_FINALIZE_SESSION_FAILURE_CODES]);
  });
});

describe("W11-C gameCore.finalizeSession v1 — golden vectors (test 1) and predicate parity", () => {
  it("every valid golden validates against the schema AND the predicate", () => {
    for (const g of golden.validRequests) {
      expect(v.request(g.request), `${g.name}: ${JSON.stringify(v.request.errors)}`).toBe(true);
      expect(isGameCoreFinalizeSessionRequest(g.request), g.name).toBe(true);
    }
    for (const g of golden.validResponses) {
      expect(v.response(g.response), `${g.name}: ${JSON.stringify(v.response.errors)}`).toBe(true);
      expect(isGameCoreFinalizeSessionResponse(g.response), g.name).toBe(true);
    }
    for (const g of golden.validFailures) {
      expect(v.failure(g.failure), `${g.name}: ${JSON.stringify(v.failure.errors)}`).toBe(true);
      expect(isGameCoreFinalizeSessionFailure(g.failure), g.name).toBe(true);
    }
  });

  it("every rejected golden is rejected by the predicate and, unless predicateOnly, by the schema", () => {
    let predicateOnly = 0;
    for (const g of golden.rejectedRequests) {
      expect(isGameCoreFinalizeSessionRequest(g.request), g.name).toBe(false);
      if (g.predicateOnly) {
        predicateOnly += 1;
        expect(v.request(g.request), `${g.name} is the documented schema gap`).toBe(true);
      } else {
        expect(v.request(g.request), g.name).toBe(false);
      }
    }
    expect(predicateOnly).toBe(1);
    for (const g of golden.rejectedResponses) {
      expect(v.response(g.response), g.name).toBe(false);
      expect(isGameCoreFinalizeSessionResponse(g.response), g.name).toBe(false);
    }
    for (const g of golden.rejectedFailures) {
      expect(v.failure(g.failure), g.name).toBe(false);
      expect(isGameCoreFinalizeSessionFailure(g.failure), g.name).toBe(false);
    }
  });

  it("the digest vectors follow the D-W11-13 rule: order-preserving, so a reordering changes the digest", () => {
    for (const d of golden.digestVectors) {
      expect(v.evidence(d.evidence), d.name).toBe(true);
      expect(d.evidenceDigest, d.name).toMatch(/^[0-9a-f]{64}$/);
      expect(digest(d.evidence), d.name).toBe(d.evidenceDigest);
    }
    const [inOrder, reordered] = golden.digestVectors;
    expect(new Set((inOrder!.evidence.answers as Json[]).map((a) => a.itemId))).toEqual(
      new Set((reordered!.evidence.answers as Json[]).map((a) => a.itemId)),
    );
    expect(inOrder!.evidenceDigest).not.toBe(reordered!.evidenceDigest);
    // the committed response golden carries the digest of the first request's evidence
    expect(golden.validResponses[0]!.response.evidenceDigest).toBe(digest(golden.validRequests[0]!.request.evidence));
  });
});

describe("W11-C gameCore.finalizeSession v1 — request rules (test 4)", () => {
  const base = () => clone(golden.validRequests[0]!.request);

  it("rejects duplicate itemIds (predicate; schema rejects the exact duplicate), finalizationVersion 0 and additionalProperties", () => {
    const answers = (base().evidence as { answers: Json[] }).answers;
    const exactDup = { ...base(), evidence: { answers: [answers[0], answers[0]] } };
    expect(v.request(exactDup)).toBe(false);
    expect(isGameCoreFinalizeSessionRequest(exactDup)).toBe(false);
    const sameItem = { ...base(), evidence: { answers: [answers[0], { ...answers[0], elapsedMs: 1 }] } };
    expect(isGameCoreFinalizeSessionRequest(sameItem)).toBe(false);

    const v0 = { ...base(), finalizationVersion: 0 };
    expect(v.request(v0)).toBe(false);
    expect(isGameCoreFinalizeSessionRequest(v0)).toBe(false);

    for (const extra of [
      { ...base(), clientScore: 1 },
      { ...base(), evidence: { answers, extra: true } },
      { ...base(), evidence: { answers: [{ ...answers[0], points: 100 }] } },
    ]) {
      expect(v.request(extra)).toBe(false);
      expect(isGameCoreFinalizeSessionRequest(extra)).toBe(false);
    }
  });

  it("bounds the evidence at 200 answers", () => {
    const answers = (n: number) => Array.from({ length: n }, (_, i) => ({ itemId: `item-${i}`, selectedIndex: i % 4, elapsedMs: 1000 }));
    const ok = { ...base(), evidence: { answers: answers(GAME_CORE_FINALIZE_MAX_ANSWERS) } };
    const tooMany = { ...base(), evidence: { answers: answers(GAME_CORE_FINALIZE_MAX_ANSWERS + 1) } };
    expect(v.request(ok)).toBe(true);
    expect(isGameCoreFinalizeSessionRequest(ok)).toBe(true);
    expect(v.request(tooMany)).toBe(false);
    expect(isGameCoreFinalizeSessionRequest(tooMany)).toBe(false);
  });
});

describe("W11-C gameCore.finalizeSession v1 — stored scope projection (review finding: game-api stores the client scope unchecked)", () => {
  // Scopes game-api really stores today: `request.scope ?? { mode: "karisik" }` is kept as sent, and the question
  // providers read only the keys the mode uses. Each fails the closed contract scope as stored.
  const STORED: Array<[string, unknown, unknown]> = [
    ["karisik + stray subjectSlug", { mode: "karisik", subjectSlug: "tarih" }, { mode: "karisik" }],
    ["karisik + stray non-string keys", { mode: "karisik", subjectSlug: 5, extra: { a: 1 } }, { mode: "karisik" }],
    ["ders + stray topicSlug", { mode: "ders", subjectSlug: "tarih", topicSlug: "x" }, { mode: "ders", subjectSlug: "tarih" }],
    ["konu + stray key", { mode: "konu", subjectSlug: "tarih", topicSlug: "x", note: "n" }, { mode: "konu", subjectSlug: "tarih", topicSlug: "x" }],
  ];

  it.each(STORED)("%s: rejected as stored, projected onto the closed scope the session was played with", (_n, stored, expected) => {
    expect(v.scope(stored)).toBe(false);
    expect(isGameCoreFinalizeScope(stored)).toBe(false);
    const projected = toGameCoreFinalizeScope(stored);
    expect(projected).toEqual(expected);
    expect(v.scope(projected)).toBe(true);
    expect(isGameCoreFinalizeScope(projected)).toBe(true);
  });

  it("is the identity on every already-valid scope", () => {
    for (const s of [{ mode: "karisik" }, { mode: "ders", subjectSlug: "tarih" }, { mode: "konu", subjectSlug: "tarih", topicSlug: "x" }]) {
      expect(v.scope(s)).toBe(true);
      expect(toGameCoreFinalizeScope(s)).toEqual(s);
    }
  });

  it("returns null (never a default) when the stored scope cannot be projected", () => {
    for (const stored of [
      null,
      "karisik",
      0,
      [],
      {},
      { mode: "zzz" },
      { mode: "ders" },
      { mode: "ders", subjectSlug: "" },
      { mode: "ders", subjectSlug: 5 },
      { mode: "ders", subjectSlug: "a".repeat(129) },
      { mode: "konu", subjectSlug: "tarih" },
      { mode: "konu", topicSlug: "x" },
    ]) {
      expect(toGameCoreFinalizeScope(stored), JSON.stringify(stored)).toBeNull();
    }
  });

  it("a result echoing a stored stray-key scope fails the response contract; the projected one passes", () => {
    const response = clone(golden.validResponses[0]!.response) as { result: Json };
    response.result.scope = { mode: "karisik", subjectSlug: "tarih" };
    expect(v.response(response)).toBe(false);
    expect(isGameCoreFinalizeSessionResponse(response)).toBe(false);
    response.result.scope = toGameCoreFinalizeScope(response.result.scope) as unknown as Json;
    expect(v.response(response)).toBe(true);
    expect(isGameCoreFinalizeSessionResponse(response)).toBe(true);
  });
});

describe("W11-C gameCore.finalizeSession v1 — TS mirror field parity (test 5)", () => {
  it("every mirror field list equals the schema's declared properties of a closed object", () => {
    for (const [name, fields] of PARITY) expect(fieldParity(fields, schema.$defs[name]), name).toEqual([]);
  });

  it("BITE: the parity check fails on a mutated copy of a mirror (a renamed field)", () => {
    const mutated = GAME_CORE_FINALIZE_RESULT_FIELDS.map((f) => (f === "totalScore" ? "score" : f));
    expect(fieldParity(mutated, schema.$defs.GameCoreFinalizeResult)).toEqual(["schema-only:totalScore", "mirror-only:score"]);
    const mutatedRequest = GAME_CORE_FINALIZE_REQUEST_FIELDS.map((f) => (f === "evidence" ? "answers" : f));
    expect(fieldParity(mutatedRequest, schema.$defs.GameCoreFinalizeSessionRequest).length).toBeGreaterThan(0);
  });
});

/** The Java reserved words (JLS §3.9 keywords + reserved literals + restricted identifiers). */
const JAVA_RESERVED = new Set(
  (
    "abstract assert boolean break byte case catch char class const continue default do double else enum extends final " +
    "finally float for goto if implements import instanceof int interface long native new package private protected public " +
    "return short static strictfp super switch synchronized this throw throws transient try void volatile while true false " +
    "null var yield record sealed permits"
  ).split(" "),
);

describe("W11-C — $defs collision rules (test 7, §3.4a)", () => {
  it("no W11-C $defs name equals another bundled name case-insensitively, and none is a Java reserved word", async () => {
    const bundled = (await bundleSchema(SCHEMA_ROOT)) as unknown as { $defs: Record<string, unknown> };
    const all = Object.keys(bundled.$defs);
    const ours = new Set<string>();
    for (const m of W11C_MODULES) {
      const doc = JSON.parse(await readFile(path.join(SCHEMA_ROOT, m), "utf8")) as SchemaDoc;
      for (const n of Object.keys(doc.$defs)) ours.add(n);
    }
    expect(ours.size).toBeGreaterThan(20);
    for (const n of ours) {
      expect(all, `${n} bundled`).toContain(n);
      const sameCi = all.filter((o) => o.toLowerCase() === n.toLowerCase());
      expect(sameCi, `${n} case-insensitive collision`).toEqual([n]);
      expect(JAVA_RESERVED.has(n) || JAVA_RESERVED.has(n.toLowerCase()), `${n} Java reserved`).toBe(false);
    }
    // the bundle as a whole stays case-insensitively unique (Windows file system: one Java file per type)
    expect(new Set(all.map((n) => n.toLowerCase())).size).toBe(all.length);
  });
});
