/**
 * @fileoverview Knowledge Engine hashes and deterministic ContentVersion identity on the Core (Node) side (W5-C;
 * WAVE5_EXECUTION_BRIEF §2 T4 / §4 "W5-C"; WAVE5_KE_QB_PLAN §2.2). Golden vectors:
 * `contracts/conformance/knowledge-engine.content-hash.v1.golden.json` — the Spring `KeCanonicalJson` is held to the
 * same file, so a hash computed here equals the one Spring computes for the same body.
 *
 *   - `content_hash` = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 canonical JSON of a published body
 *     (`keCanonicalJson`, runtime-neutral, in `@kpss/contracts`). The body is validated against the closed W5-C body
 *     contract first, so a malformed body can never be hashed into a "valid-looking" hash.
 *   - the same canonical sha256 hashes authoring rows (`effects[].postStateHash`, snapshot reconciliation).
 *   - `content_version_id` = the RFC 4122 §4.3 name-based UUID (MD5, version 3, IETF variant) of
 *     `UTF-8("kpss-os:knowledge-engine:v1:content-version:" + kind + ":" + artifactId + ":" + publishSequence)` —
 *     byte-for-byte the Java `java.util.UUID` name-based factory the Spring side uses (the `CurriculumIdentity`
 *     convention).
 *
 * Server-side only (uses `node:crypto`). Nothing here reads or writes a database.
 */

import { createHash } from "node:crypto";

import {
  KE_ARTIFACT_KINDS,
  KE_CONTENT_VERSION_ID_NAMESPACE,
  isKeLowerUuid,
  isKePublishedArtifactBody,
  keCanonicalJson,
  type KeArtifactKind,
  type KePublishedBody,
} from "@kpss/contracts";

/** Lowercase hex sha256 of the UTF-8 bytes of an (already canonical) JSON text. */
export function keSha256Hex(canonicalJson: string): string {
  return createHash("sha256").update(canonicalJson, "utf8").digest("hex");
}

/** sha256 of the RFC 8785 canonical JSON of any JSON value (throws `KeCanonicalJsonError` when it has no canonical form). */
export function keCanonicalSha256(value: unknown): string {
  return keSha256Hex(keCanonicalJson(value));
}

/** Thrown when a value handed to {@link keContentHash} is not a valid closed published body. */
export class KeInvalidPublishedBodyError extends Error {
  constructor() {
    super("not a valid KePublishedArtifactBody (closed W5-C body contract, canonical ordering, RFC 8785-canonicalizable)");
    this.name = "KeInvalidPublishedBodyError";
  }
}

/** The `content_hash` of a published body. Validates the body against the closed contract first (fail closed). */
export function keContentHash(body: unknown): string {
  if (!isKePublishedArtifactBody(body)) throw new KeInvalidPublishedBodyError();
  return keCanonicalSha256(body satisfies KePublishedBody);
}

/** The hash of one authoring row in the snapshot ROW ENCODING (`effects[].postStateHash`, reconciliation row hashes). */
export function keAuthoringRowHash(row: Record<string, unknown>): string {
  return keCanonicalSha256(row);
}

function assertIdentityInput(kind: KeArtifactKind, artifactId: string, publishSequence: number): void {
  if (!(KE_ARTIFACT_KINDS as readonly string[]).includes(kind)) throw new Error(`unknown KE artifact kind ${JSON.stringify(kind)}`);
  if (!isKeLowerUuid(artifactId)) throw new Error(`artifactId must be a lowercase UUID, got ${JSON.stringify(artifactId)}`);
  if (!Number.isSafeInteger(publishSequence) || publishSequence < 1) throw new Error(`publishSequence must be an integer >= 1, got ${publishSequence}`);
}

/** The exact name hashed into a ContentVersion id. */
export function keContentVersionIdName(kind: KeArtifactKind, artifactId: string, publishSequence: number): string {
  assertIdentityInput(kind, artifactId, publishSequence);
  return `${KE_CONTENT_VERSION_ID_NAMESPACE}:${kind}:${artifactId}:${publishSequence}`;
}

/** The Java `java.util.UUID` name-based factory over `name.getBytes(UTF_8)`: MD5, then version 3 and the IETF variant; lowercase text. */
export function keNameUuidFromBytes(name: string): string {
  const md5 = createHash("md5").update(name, "utf8").digest();
  md5[6] = (md5[6] & 0x0f) | 0x30;
  md5[8] = (md5[8] & 0x3f) | 0x80;
  const hex = md5.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** The deterministic `content_version_id` of (kind, artifact, publish sequence). */
export function keContentVersionId(kind: KeArtifactKind, artifactId: string, publishSequence: number): string {
  return keNameUuidFromBytes(keContentVersionIdName(kind, artifactId, publishSequence));
}

/** True iff `contentVersionId` is the deterministic id of (kind, artifact, publish sequence). Never throws. */
export function isKeContentVersionIdFor(contentVersionId: unknown, kind: KeArtifactKind, artifactId: string, publishSequence: number): boolean {
  try {
    return contentVersionId === keContentVersionId(kind, artifactId, publishSequence);
  } catch {
    return false;
  }
}
