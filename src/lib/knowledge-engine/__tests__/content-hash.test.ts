/**
 * W5-C — Knowledge Engine content_hash, row hashes and deterministic ContentVersion identity on the Core side, held to
 * the language-neutral golden vectors (contracts/conformance/knowledge-engine.*.golden.json) the Spring module must
 * reproduce. The identity and hash vectors were cross-checked once against Java `UUID.nameUUIDFromBytes` /
 * `MessageDigest("SHA-256")` when the goldens were written.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  KeInvalidPublishedBodyError,
  isKeContentVersionIdFor,
  keAuthoringRowHash,
  keCanonicalSha256,
  keContentHash,
  keContentVersionId,
  keContentVersionIdName,
  keNameUuidFromBytes,
  keSha256Hex,
} from "../content-hash";

const CONFORMANCE = path.resolve(__dirname, "../../../../contracts/conformance");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const read = (name: string): any => JSON.parse(readFileSync(path.join(CONFORMANCE, name), "utf8"));
const hashGolden = read("knowledge-engine.content-hash.v1.golden.json");
const factGolden = read("knowledge-engine.legacy-mutation-recorded.v1.golden.json");
const publishedGolden = read("knowledge-engine.content-version-published.v1.golden.json");
const snapshotGolden = read("knowledge-engine.get-authoring-snapshot.v1.golden.json");

describe("W5-C content hash", () => {
  it("keContentHash reproduces every golden body hash (all four kinds)", () => {
    const kinds = new Set<string>();
    for (const vec of hashGolden.bodies) {
      expect(keContentHash(vec.body), vec.name).toBe(vec.contentHash);
      kinds.add(vec.body.kind);
    }
    expect(kinds).toEqual(new Set(["concept", "fact_node", "block", "page"]));
  });

  it("keContentHash fails closed on every rejected body (never hashes a malformed body)", () => {
    for (const vec of hashGolden.rejectedBodies) {
      expect(() => keContentHash(vec.body), vec.name).toThrow(KeInvalidPublishedBodyError);
    }
  });

  it("the canonical sha256 matches every canonicalization vector", () => {
    for (const vec of hashGolden.canonicalization) {
      expect(keSha256Hex(vec.canonical), vec.name).toBe(vec.sha256);
      expect(keCanonicalSha256(JSON.parse(vec.inputJson)), vec.name).toBe(vec.sha256);
    }
  });

  it("the hash is over UTF-8 bytes (a non-ASCII body hashes differently from its escaped spelling's bytes)", () => {
    expect(keSha256Hex('"ğ"')).not.toBe(keSha256Hex('"\\u011f"'));
    expect(keCanonicalSha256("ğ")).toBe(keSha256Hex('"ğ"'));
  });
});

describe("W5-C row hashes", () => {
  it("every legacy fact effect's postStateHash is the row hash of its post-state row; publication.bodyHash is a golden body hash", () => {
    const bodyHashes = new Set(hashGolden.bodies.map((b: { contentHash: string }) => b.contentHash));
    for (const vec of factGolden.vectors) {
      vec.event.payload.effects.forEach((effect: { postStateHash: string | null }, i: number) => {
        const row = vec.postStateRows[i].row;
        expect(effect.postStateHash, vec.name).toBe(row === null ? null : keAuthoringRowHash(row));
      });
      if (vec.event.payload.publication) expect(bodyHashes.has(vec.event.payload.publication.bodyHash), vec.name).toBe(true);
    }
  });

  it("every snapshot page row hash is the row hash", () => {
    for (const p of snapshotGolden.pages) {
      expect(p.page.rows.map((r: Record<string, unknown>) => keAuthoringRowHash(r)), p.name).toEqual(p.rowHashes);
    }
  });
});

describe("W5-C deterministic ContentVersion identity", () => {
  it("reproduces every golden identity vector (name and UUID)", () => {
    expect(hashGolden.contentVersionIdentity.length).toBeGreaterThanOrEqual(5);
    for (const vec of hashGolden.contentVersionIdentity) {
      expect(keContentVersionIdName(vec.artifactKind, vec.artifactId, vec.publishSequence)).toBe(vec.name);
      expect(keContentVersionId(vec.artifactKind, vec.artifactId, vec.publishSequence)).toBe(vec.contentVersionId);
    }
  });

  it("is a version-3 / IETF-variant UUID, like Java UUID.nameUUIDFromBytes", () => {
    for (const vec of hashGolden.contentVersionIdentity) {
      expect(vec.contentVersionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    // Java: UUID.nameUUIDFromBytes("".getBytes(UTF_8)) = d41d8cd9-8f00-3204-a980-0998ecf8427e (MD5 of the empty string)
    expect(keNameUuidFromBytes("")).toBe("d41d8cd9-8f00-3204-a980-0998ecf8427e");
  });

  it("refuses non-canonical identity inputs instead of minting a second id for the same artifact", () => {
    const id = hashGolden.contentVersionIdentity[0];
    expect(() => keContentVersionId(id.artifactKind, id.artifactId.toUpperCase(), 1)).toThrow(/lowercase/);
    expect(() => keContentVersionId(id.artifactKind, id.artifactId, 0)).toThrow(/>= 1/);
    expect(() => keContentVersionId(id.artifactKind, id.artifactId, 1.5)).toThrow(/>= 1/);
    expect(() => keContentVersionId("glossary_entry" as never, id.artifactId, 1)).toThrow(/kind/);
  });

  it("every golden ContentVersion event carries the derived id; the identity-mismatch vector does not", () => {
    for (const vec of publishedGolden.vectors) {
      const p = vec.event.payload;
      expect(isKeContentVersionIdFor(p.contentVersionId, p.artifactKind, p.artifactId, p.publishSequence), vec.name).toBe(true);
    }
    const bad = publishedGolden.identityMismatch.event.payload;
    expect(isKeContentVersionIdFor(bad.contentVersionId, bad.artifactKind, bad.artifactId, bad.publishSequence)).toBe(false);
    expect(isKeContentVersionIdFor(bad.contentVersionId, bad.artifactKind, "NOT-A-UUID", 1)).toBe(false);
  });
});
