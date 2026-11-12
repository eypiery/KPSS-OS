/**
 * @fileoverview W5-C — RFC 8785 (JCS) canonical JSON for the Knowledge Engine (WAVE5_EXECUTION_BRIEF §2 T4), held to the
 * language-neutral golden vectors `contracts/conformance/knowledge-engine.content-hash.v1.golden.json` that the Spring
 * `KeCanonicalJson` must also reproduce.
 *
 * Pinned here: every golden text canonicalizes to its exact `canonical` string, re-canonicalization is idempotent, every
 * golden hash is the sha256 of the UTF-8 canonical bytes, every rejection carries its exact code, member order is UTF-16
 * (not code point) order, numbers are the ECMAScript form of the double, and the module stays runtime-neutral (no
 * `node:` import).
 *
 * Hermetic: no network, no DB.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import {
  KE_CANONICAL_JSON_REJECTIONS,
  KeCanonicalJsonError,
  isKeCanonicalizable,
  keCanonicalJson,
  keCanonicalizeJsonText,
  keCompareUtf16,
  keParseStrictJson,
  keSerializeJsonNumber,
  keSerializeJsonString,
} from "../knowledge-engine-canonical-json.js";

const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/knowledge-engine.content-hash.v1.golden.json");
const MODULE = path.join(REPO_ROOT, "packages/contracts/src/knowledge-engine-canonical-json.ts");
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

interface Golden {
  rules: { rejectionCodes: string[] };
  canonicalization: Array<{ name: string; inputJson: string; canonical: string; sha256: string }>;
  numbers: Array<{ name: string; inputJson: string; canonical: string }>;
  rejected: Array<{ name: string; inputJson: string; code: string }>;
  rejectedValues: Array<{ name: string; construct: string; code: string }>;
  bodies: Array<{ name: string; body: unknown; canonical: string; contentHash: string }>;
}

let golden: Golden;

beforeAll(async () => {
  golden = JSON.parse(await readFile(GOLDEN, "utf8")) as Golden;
});

function rejectionOf(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof KeCanonicalJsonError) return err.code;
    throw err;
  }
}

describe("W5-C JCS — golden vectors", () => {
  it("the rejection vocabulary is the golden's", () => {
    expect([...KE_CANONICAL_JSON_REJECTIONS]).toEqual(golden.rules.rejectionCodes);
  });

  it("every canonicalization vector produces its exact canonical text and hash, idempotently", () => {
    expect(golden.canonicalization.length).toBeGreaterThanOrEqual(8);
    for (const vec of golden.canonicalization) {
      const canonical = keCanonicalizeJsonText(vec.inputJson);
      expect(canonical, vec.name).toBe(vec.canonical);
      expect(keCanonicalizeJsonText(canonical), `${vec.name} idempotent`).toBe(canonical);
      expect(sha256(canonical), vec.name).toBe(vec.sha256);
    }
  });

  it("every number vector is the ECMAScript form of the input's double", () => {
    for (const vec of golden.numbers) {
      expect(keCanonicalizeJsonText(vec.inputJson), vec.name).toBe(vec.canonical);
      expect(keCanonicalizeJsonText(`[${vec.inputJson}]`), vec.name).toBe(`[${vec.canonical}]`);
      expect(keCanonicalizeJsonText(vec.canonical), `${vec.name} idempotent`).toBe(vec.canonical);
    }
    const names = golden.numbers.map((n) => n.inputJson);
    for (const required of ["0.1", "1.5", "100.0", "1.50", "1e21", "1e-7", "5e-324", "-0", "9007199254740992", "9007199254740993"]) {
      expect(names, required).toContain(required);
    }
  });

  it("every rejected text carries its exact code", () => {
    for (const vec of golden.rejected) expect(rejectionOf(() => keCanonicalizeJsonText(vec.inputJson)), vec.name).toBe(vec.code);
  });

  it("every rejected value construct carries its exact code", () => {
    const build: Record<string, () => unknown> = {
      nan: () => [Number.NaN],
      "positive-infinity": () => ({ x: Number.POSITIVE_INFINITY }),
      "negative-infinity": () => Number.NEGATIVE_INFINITY,
      "undefined-member": () => ({ a: undefined }),
      "undefined-element": () => [undefined],
      "lone-surrogate-value": () => ({ s: "\ud800" }),
      "nul-value": () => ["a\u0000"],
    };
    expect(golden.rejectedValues.map((r) => r.name).sort()).toEqual(Object.keys(build).sort());
    for (const vec of golden.rejectedValues) expect(rejectionOf(() => keCanonicalJson(build[vec.name]())), vec.name).toBe(vec.code);
  });

  it("every golden body canonicalizes to its exact text and content hash, from the value AND from its JSON text", () => {
    expect(new Set(golden.bodies.map((b) => (b.body as { kind: string }).kind))).toEqual(new Set(["concept", "fact_node", "block", "page"]));
    for (const vec of golden.bodies) {
      expect(keCanonicalJson(vec.body), vec.name).toBe(vec.canonical);
      expect(keCanonicalizeJsonText(JSON.stringify(vec.body, null, 2)), vec.name).toBe(vec.canonical);
      expect(keCanonicalizeJsonText(vec.canonical), `${vec.name} idempotent`).toBe(vec.canonical);
      expect(sha256(vec.canonical), vec.name).toBe(vec.contentHash);
    }
  });
});

describe("W5-C JCS — properties", () => {
  const sample = {
    z: [1, 2.5, -0, 1e21, { b: "ğ", a: " " }],
    a: { y: null, x: true, "": false },
    é: "é",
    "😀": 1,
    "": 2,
  };

  it("member order is UTF-16 code-unit order, not code-point order", () => {
    expect(keCompareUtf16("😀", "")).toBeLessThan(0);
    const canonical = keCanonicalJson(sample);
    expect(canonical.indexOf('"😀"')).toBeLessThan(canonical.indexOf('""'));
  });

  it("the canonical form is independent of member insertion order", () => {
    const reversed = Object.fromEntries(Object.entries(sample).reverse());
    expect(keCanonicalJson(reversed)).toBe(keCanonicalJson(sample));
  });

  it("number serialization equals JSON.stringify for finite doubles across magnitudes", () => {
    const seeds = [0, 1, -1, 0.1, 0.2 + 0.1, 1 / 3, Math.PI, 1e-7, 1e-6, 1e20, 1e21, 2 ** 53, 2 ** 53 + 2, Number.MAX_VALUE, Number.MIN_VALUE, -1.5e-9];
    let x = 0.123456789;
    for (let i = 0; i < 500; i++) {
      x = (x * 9301 + 49297) % 233280;
      seeds.push(x / 7 ** (i % 30), -x * 10 ** (i % 25));
    }
    for (const n of seeds) expect(keSerializeJsonNumber(n), String(n)).toBe(JSON.stringify(n));
    expect(keSerializeJsonNumber(-0)).toBe("0");
  });

  it("string serialization equals JSON.stringify for every well-formed BMP code unit except U+0000 and the surrogates", () => {
    for (let c = 1; c < 0x10000; c++) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      const s = String.fromCharCode(c);
      expect(keSerializeJsonString(s)).toBe(JSON.stringify(s));
    }
  });

  it("parsing is strict RFC 8259 and keeps `__proto__` as a plain data member", () => {
    const parsed = keParseStrictJson('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.keys(parsed)).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(rejectionOf(() => keParseStrictJson("[".repeat(1001) + "]".repeat(1001)))).toBe("INVALID_JSON");
    expect(keParseStrictJson("[".repeat(1000) + "]".repeat(1000))).toBeDefined();
  });

  it("values outside the JSON data model are refused, never coerced", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const bad of [new Date(0), new Map(), BigInt(1), () => 1, Symbol("x"), cyclic, [1, , 3], { [Symbol("k")]: 1 }]) {
      expect(isKeCanonicalizable(bad)).toBe(false);
    }
    // a shared (non-cyclic) reference is fine
    const shared = { k: 1 };
    expect(keCanonicalJson({ a: shared, b: shared })).toBe('{"a":{"k":1},"b":{"k":1}}');
    expect(keCanonicalJson(Object.assign(Object.create(null), { b: 1, a: 2 }))).toBe('{"a":2,"b":1}');
  });

  it("the error names the location of the defect", () => {
    try {
      keCanonicalJson({ a: [{ b: Number.NaN }] });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(KeCanonicalJsonError);
      expect((err as KeCanonicalJsonError).at).toBe("/a/0/b");
    }
  });

  it("the canonicalizer is runtime-neutral: no `node:` import", async () => {
    const source = await readFile(MODULE, "utf8");
    expect(source).not.toMatch(/from\s+["']node:/);
    expect(source).not.toMatch(/require\(["']node:/);
  });
});
