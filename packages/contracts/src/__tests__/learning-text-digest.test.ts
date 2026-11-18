/**
 * @fileoverview W7-C — the shared Learning value types (`contracts/schema/shared/learning-legacy-values.v1.json`;
 * WAVE7_EXECUTION_BRIEF §4 "W7-C", T19, T22).
 *
 *   (a) registration — the shared module is in the manifest (kind shared, milestone W7-C) and in MODULE_ORDER before the
 *       five facts; the T22 scalar leaves are inlined by the bundler (every runtime renders the plain primitive);
 *   (b) digests — the dependency-free SHA-256 / UTF-8 of `learning-text-digest.ts` equal Node `crypto` + `Buffer` on the
 *       brief's vectors (empty string, multi-byte Turkish text, 64 KiB text) plus 4-byte code points, a lone surrogate
 *       and block-boundary lengths; the tags digest equals Node `crypto` over the JCS (= `JSON.stringify`) array and
 *       counts PostgreSQL `cardinality`;
 *   (c) T22 domains — each hand-written predicate agrees with the Ajv-compiled shared definition on accept / reject
 *       vectors (empty / unknown codes, 24 vs 25 code points, SMALLINT bounds, `UNREPRESENTABLE`, five-digit years,
 *       millisecond-only timestamps, closed digests, nested / null tags elements).
 *
 * Hermetic: no network, no DB.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER, bundleSchema } from "../../../../contracts/codegen/bundle.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  LEARNER_LEARNING_FACTS_AGGREGATE_TYPE,
  computeTagsDigest,
  computeTextDigest,
  computeTextDigestOrNull,
  isLearningLegacyCode24,
  isLearningLegacyDate,
  isLearningLegacyKey128,
  isLearningLegacySmallint,
  isLearningLegacyTagsElement,
  isLearningLegacyTimestamp,
  isTagsDigest,
  isTextDigest,
  isTextDigestOrNull,
  learningCodePointLength,
  learningSha256Hex,
  learningTagsCardinality,
  learningUtf8Bytes,
  type LearningLegacyTagsElement,
} from "../learning-text-digest.js";

const MODULE = "shared/learning-legacy-values.v1.json";
type Validate = ((v: unknown) => boolean) & { errors?: unknown };

const nodeDigest = (text: string) => {
  const bytes = Buffer.from(text, "utf8");
  return { sha256: createHash("sha256").update(bytes).digest("hex"), length: bytes.length };
};

let v: Record<string, Validate>;

beforeAll(async () => {
  const { def } = await resolveGraph();
  v = {};
  for (const name of ["LegacyCode24", "LegacyKey128", "LegacySmallint", "LegacyDate", "LegacyTimestamp", "TextDigest", "TextDigestOrNull", "TagsDigest", "LegacyTagsElement"]) {
    v[name] = def(MODULE, name) as Validate;
  }
});

describe("W7-C shared Learning values — (a) registration", () => {
  it("is a shared v1 module of milestone W7-C, ordered before the five facts", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("shared");
    expect(entry!.name).toBe("progress.learningLegacyValues");
    expect(entry!.milestone).toBe("W7-C");
    const at = MODULE_ORDER.indexOf(MODULE);
    expect(at).toBeGreaterThan(-1);
    for (const m of ["topic-progress-changed", "wrong-answer-changed", "sr-review-recorded", "study-session-state-changed", "sr-item-state-changed"]) {
      expect(MODULE_ORDER.indexOf(`events/${m}.v1.json`), m).toBeGreaterThan(at);
    }
    const doc = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as { $defs: Record<string, { const?: string }> };
    expect(doc.$defs.LearnerLearningFactsAggregateType!.const).toBe(LEARNER_LEARNING_FACTS_AGGREGATE_TYPE);
  });

  it("the five T22 scalar leaves are inlined by the bundler; the digests and the tags element stay named types", async () => {
    const bundled = (await bundleSchema()) as unknown as { $defs: Record<string, unknown> };
    for (const inlined of ["LegacyCode24", "LegacyKey128", "LegacySmallint", "LegacyDate", "LegacyTimestamp"]) {
      expect(bundled.$defs[inlined], inlined).toBeUndefined();
    }
    for (const named of ["TextDigest", "TextDigestOrNull", "TagsDigest", "LegacyTagsElement", "LearnerLearningFactsAggregateType"]) {
      expect(bundled.$defs[named], named).toBeDefined();
    }
  });
});

describe("W7-C shared Learning values — (b) digests equal Node crypto", () => {
  const vectors: Array<[string, string]> = [
    ["empty string", ""],
    ["ascii", "planner-task"],
    ["multi-byte Turkish text", "Çalışma notlarım: ğüşıöç ĞÜŞİÖÇ — paragrafın ana düşüncesi."],
    ["4-byte code points", "𝕏🙂 deneme 𝔸"],
    ["64 KiB text", "ç".repeat(32 * 1024)],
    ["55 bytes (one block with length)", "a".repeat(55)],
    ["56 bytes (spills into a second block)", "a".repeat(56)],
    ["64 bytes", "a".repeat(64)],
    ["control characters and NUL", "a\u0000b\tc\nd\u001f"],
  ];

  it("computeTextDigest equals Node crypto + Buffer on every vector", () => {
    for (const [name, text] of vectors) expect(computeTextDigest(text), name).toEqual(nodeDigest(text));
    expect(nodeDigest("ç".repeat(32 * 1024)).length).toBe(64 * 1024);
  });

  it("the UTF-8 encoder equals Buffer, including a lone surrogate (U+FFFD, as Buffer and TextEncoder do)", () => {
    for (const text of ["", "çğü", "𝕏", "x\ud800y", "\udc00", "end\ud83d"]) {
      expect(Buffer.from(learningUtf8Bytes(text)).equals(Buffer.from(text, "utf8")), JSON.stringify(text)).toBe(true);
    }
    expect(learningSha256Hex(new Uint8Array())).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("the nullable digest is null only for SQL NULL; the empty string has a real digest", () => {
    expect(computeTextDigestOrNull(null)).toBeNull();
    expect(computeTextDigestOrNull("")).toEqual(nodeDigest(""));
  });

  it("computeTagsDigest hashes the JCS (= JSON.stringify) array and counts PostgreSQL cardinality", () => {
    const cases: Array<[LearningLegacyTagsElement[], number]> = [
      [[], 0],
      [["paragraf", "ana-düşünce"], 2],
      [["a", null, "NULL"], 3],
      [[["a", "b"], ["c", null]], 4],
      [['quote " and \\ backslash', "ç\u0001"], 2],
    ];
    for (const [tags, count] of cases) {
      const ref = createHash("sha256").update(Buffer.from(JSON.stringify(tags), "utf8")).digest("hex");
      expect(computeTagsDigest(tags), JSON.stringify(tags)).toEqual({ sha256: ref, count });
      expect(learningTagsCardinality(tags)).toBe(count);
    }
    // order is significant and a NULL element differs from the text "NULL"
    expect(computeTagsDigest(["a", "b"]).sha256).not.toBe(computeTagsDigest(["b", "a"]).sha256);
    expect(computeTagsDigest([null]).sha256).not.toBe(computeTagsDigest(["NULL"]).sha256);
    expect(() => computeTagsDigest([1 as unknown as string])).toThrow(TypeError);
  });

  it("every computed digest is a valid TextDigest / TagsDigest under the schema AND the predicate", () => {
    for (const [, text] of vectors) {
      const d = computeTextDigest(text);
      expect(v.TextDigest!(d)).toBe(true);
      expect(isTextDigest(d)).toBe(true);
    }
    const t = computeTagsDigest(["a"]);
    expect(v.TagsDigest!(t)).toBe(true);
    expect(isTagsDigest(t)).toBe(true);
  });
});

describe("W7-C shared Learning values — (c) T22 predicates agree with the Ajv-compiled shared definitions", () => {
  const sha = "a".repeat(64);
  const table: Array<[string, (x: unknown) => boolean, unknown[], unknown[]]> = [
    ["LegacyCode24", isLearningLegacyCode24, ["", "konu", "bilinmeyen", "ç".repeat(24), "𝕏".repeat(24)], ["ç".repeat(25), "𝕏".repeat(25), null, 1, undefined]],
    ["LegacyKey128", isLearningLegacyKey128, ["", "paragraf", "k".repeat(128), "𝕏".repeat(128)], ["k".repeat(129), null, 3]],
    ["LegacySmallint", isLearningLegacySmallint, [-32768, -5, 0, 2, 101, 32767], [32768, -32769, 1.5, "7", null, Number.NaN]],
    ["LegacyDate", isLearningLegacyDate, ["2026-11-18", "0001-01-01", "9999-12-31", "UNREPRESENTABLE"], ["10000-01-01", "infinity", "-infinity", "2026-1-18", "unrepresentable", "2026-11-18T00:00:00.000000Z", null]],
    [
      "LegacyTimestamp",
      isLearningLegacyTimestamp,
      ["2026-11-18T09:30:00.123456Z", "0001-01-01T00:00:00.000000Z", "UNREPRESENTABLE"],
      ["2026-11-18T09:30:00.123Z", "2026-11-18T09:30:00Z", "2026-11-18T09:30:00.1234567Z", "10000-01-01T00:00:00.000000Z", "2026-11-18T09:30:00.123456+00:00", null],
    ],
    ["TextDigest", isTextDigest, [{ sha256: sha, length: 0 }, { sha256: sha, length: 65536 }], [null, { sha256: sha.toUpperCase(), length: 1 }, { sha256: sha, length: -1 }, { sha256: sha, length: 1.5 }, { sha256: sha }, { sha256: sha, length: 1, x: 1 }, "text", { sha256: "abc", length: 1 }]],
    ["TextDigestOrNull", isTextDigestOrNull, [null, { sha256: sha, length: 3 }], [{ sha256: sha, length: 3, extra: true }, { length: 3 }, "x", { sha256: sha, count: 3 }]],
    ["TagsDigest", isTagsDigest, [{ sha256: sha, count: 0 }, { sha256: sha, count: 7 }], [null, { sha256: sha, length: 1 }, { sha256: sha, count: -1 }, { sha256: sha, count: 1, x: 1 }, ["a"]]],
    ["LegacyTagsElement", isLearningLegacyTagsElement, ["a", null, [], ["a", null], [["a"], [null, "b"]]], [1, true, { a: 1 }, ["a", 1], [[{}]]]],
  ];

  for (const [name, predicate, accept, reject] of table) {
    it(`${name}: schema and predicate accept and reject the same values`, () => {
      for (const x of accept) {
        expect(v[name]!(x), `${name} accepts ${JSON.stringify(x)}: ${JSON.stringify(v[name]!.errors)}`).toBe(true);
        expect(predicate(x), `${name} predicate accepts ${JSON.stringify(x)}`).toBe(true);
      }
      for (const x of reject) {
        if (x !== undefined) expect(v[name]!(x), `${name} rejects ${JSON.stringify(x)}`).toBe(false);
        expect(predicate(x), `${name} predicate rejects ${JSON.stringify(x)}`).toBe(false);
      }
    });
  }

  it("lengths are counted in Unicode code points (the JSON Schema maxLength unit), not UTF-16 units or bytes", () => {
    expect(learningCodePointLength("𝕏".repeat(24))).toBe(24);
    expect("𝕏".repeat(24).length).toBe(48);
    expect(v.LegacyCode24!("𝕏".repeat(24))).toBe(true);
  });
});
