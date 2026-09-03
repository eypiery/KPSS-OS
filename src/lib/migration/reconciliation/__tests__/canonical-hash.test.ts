/**
 * @fileoverview W0-C4 — canonicalization + hashing + identity primitives.
 */

import { describe, expect, it } from "vitest";
import {
  canonicalize,
  canonicalStringify,
  canonicalRowHash,
  rowSetChecksum,
  resolveRowKey,
  indexByIdentity,
} from "../index";

describe("canonicalize — explicit normalization rules", () => {
  it("sorts object keys — insertion order does not matter", () => {
    const a = canonicalStringify({ b: 1, a: 2, c: { z: 1, y: 2 } });
    const b = canonicalStringify({ c: { y: 2, z: 1 }, a: 2, b: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":2,"b":1,"c":{"y":2,"z":1}}');
  });

  it("preserves array order (significant)", () => {
    expect(canonicalStringify([1, 2, 3])).not.toBe(canonicalStringify([3, 2, 1]));
  });

  describe("undefined vs null vs missing — LOCKED default semantics", () => {
    it("null is a PRESENT value: hash({a:null}) !== hash({})", () => {
      expect(canonicalStringify({ a: null })).toBe('{"a":null}');
      expect(canonicalRowHash({ a: null })).not.toBe(canonicalRowHash({}));
    });

    it("an undefined object property is DROPPED by default: hash({a:undefined}) === hash({})", () => {
      expect(canonicalStringify({ a: undefined })).toBe("{}");
      expect(canonicalRowHash({ a: undefined })).toBe(canonicalRowHash({}));
    });

    it("null and undefined are therefore NOT equal by default", () => {
      expect(canonicalRowHash({ a: null })).not.toBe(canonicalRowHash({ a: undefined }));
    });

    it("mixed row: undefined keys vanish, null keys stay", () => {
      expect(canonicalStringify({ b: undefined, a: null, c: 1, d: undefined })).toBe('{"a":null,"c":1}');
    });

    it("dropUndefined:false KEEPS an undefined property as an explicit marker, still distinct from null", () => {
      expect(canonicalStringify({ a: undefined }, { dropUndefined: false })).toBe('{"a":{"$undefined":true}}');
      const kept = canonicalRowHash({ a: undefined }, { dropUndefined: false });
      expect(kept).not.toBe(canonicalRowHash({ a: null }, { dropUndefined: false }));
      expect(kept).not.toBe(canonicalRowHash({}, { dropUndefined: false }));
    });

    it("treatNullAsAbsent:true drops a null PROPERTY (opt-in only), leaving a bare null untouched", () => {
      const opts = { treatNullAsAbsent: true };
      expect(canonicalRowHash({ a: null }, opts)).toBe(canonicalRowHash({}, opts));
      expect(canonicalStringify(null, opts)).toBe("null");
    });

    it("array: an undefined element becomes the explicit marker — indexes never shift, distinct from null", () => {
      expect(canonicalStringify([1, undefined, 3])).toBe('[1,{"$undefined":true},3]');
      expect(canonicalStringify([undefined, undefined])).toBe('[{"$undefined":true},{"$undefined":true}]');
      expect(canonicalRowHash([1, undefined, 3])).not.toBe(canonicalRowHash([1, null, 3]));
      // position is preserved: not collapsed to [1,3]
      expect(canonicalRowHash([1, undefined, 3])).not.toBe(canonicalRowHash([1, 3]));
    });

    it("bare top-level undefined canonicalizes to the explicit marker", () => {
      expect(canonicalStringify(undefined)).toBe('{"$undefined":true}');
      expect(canonicalStringify(null)).toBe("null");
      expect(canonicalRowHash(undefined)).not.toBe(canonicalRowHash(null));
    });

    it("nested: the same rules apply at every depth", () => {
      expect(canonicalStringify({ x: { a: undefined, b: null }, y: [undefined] })).toBe(
        '{"x":{"b":null},"y":[{"$undefined":true}]}',
      );
    });
  });

  it("collapses -0 to 0 and rejects non-finite numbers", () => {
    expect(canonicalStringify(-0)).toBe("0");
    expect(() => canonicalize(Number.NaN)).toThrow();
    expect(() => canonicalize(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("optionally rounds floats to a fixed precision", () => {
    expect(canonicalStringify(0.1 + 0.2, { numberPrecision: 2 })).toBe("0.3");
  });

  it("normalizes Date to its UTC ISO string", () => {
    const iso = "2026-09-02T12:00:00.000Z";
    expect(canonicalStringify(new Date(iso))).toBe(JSON.stringify(iso));
    expect(canonicalRowHash({ at: new Date(iso) })).toBe(canonicalRowHash({ at: iso }));
  });

  it("serializes bigint via an explicit marker", () => {
    expect(canonicalStringify({ n: BigInt(10) })).toBe('{"n":{"$bigint":"10"}}');
  });

  it("rejects functions, symbols, and non-plain class instances", () => {
    expect(() => canonicalize({ f: (() => 1) as never })).toThrow();
    expect(() => canonicalize({ s: Symbol("x") as never })).toThrow();
    class Foo {
      x = 1;
    }
    expect(() => canonicalize({ o: new Foo() as never })).toThrow();
  });

  it("optionally trims strings", () => {
    expect(canonicalStringify("  hi  ", { trimStrings: true })).toBe('"hi"');
  });
});

describe("canonicalRowHash — deterministic content hash", () => {
  const row = { id: "r1", topicId: "t1", score: 72, done: true, at: "2026-09-02T12:00:00.000Z" };

  it("is stable across repeated calls", () => {
    expect(canonicalRowHash(row)).toBe(canonicalRowHash(row));
  });

  it("is independent of object key order", () => {
    const reordered = { at: row.at, done: row.done, score: row.score, topicId: row.topicId, id: row.id };
    expect(canonicalRowHash(reordered)).toBe(canonicalRowHash(row));
  });

  it("changes deterministically when one field changes", () => {
    const mutated = { ...row, score: 73 };
    const h1 = canonicalRowHash(mutated);
    expect(h1).not.toBe(canonicalRowHash(row));
    expect(h1).toBe(canonicalRowHash({ ...row, score: 73 })); // same change -> same hash
  });

  it("is a lowercase 64-char hex sha-256 digest", () => {
    expect(canonicalRowHash(row)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("rowSetChecksum — order-independent", () => {
  const rows = [
    { id: "a", v: 1 },
    { id: "b", v: 2 },
    { id: "c", v: 3 },
  ];

  it("does not depend on row order", () => {
    const shuffled = [rows[2], rows[0], rows[1]];
    expect(rowSetChecksum(shuffled)).toBe(rowSetChecksum(rows));
  });

  it("changes when any row content changes", () => {
    const mutated = [rows[0], { id: "b", v: 99 }, rows[2]];
    expect(rowSetChecksum(mutated)).not.toBe(rowSetChecksum(rows));
  });

  it("reflects row multiplicity (a duplicate changes the checksum)", () => {
    expect(rowSetChecksum([...rows, rows[0]])).not.toBe(rowSetChecksum(rows));
  });
});

describe("row identity — caller controlled", () => {
  it("supports a single column, a composite, and an extractor", () => {
    const row = { userId: "u1", topicId: "t1", other: "x" };
    expect(resolveRowKey(row, "topicId")).toContain("t1");
    expect(resolveRowKey(row, ["userId", "topicId"])).toBe("userId=s:u1|topicId=s:t1");
    expect(resolveRowKey(row, (r) => `${r.userId}:${r.topicId}`)).toBe("u1:t1");
  });

  it("indexes by identity and flags logical duplicates", () => {
    const rows = [
      { userId: "u1", topicId: "t1" },
      { userId: "u1", topicId: "t2" },
      { userId: "u1", topicId: "t1" },
    ];
    const { byKey, duplicateKeys } = indexByIdentity(rows, ["userId", "topicId"]);
    expect(byKey.size).toBe(2);
    expect(duplicateKeys).toEqual(["userId=s:u1|topicId=s:t1"]);
  });
});
