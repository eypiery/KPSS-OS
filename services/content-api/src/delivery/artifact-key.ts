/**
 * W6-A — generation-store identity (WAVE6_EXECUTION_BRIEF §2 T2, §1 C8).
 *
 *   artifactKey  = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of the artifact body
 *                  (`keCanonicalJson`, packages/contracts/src/knowledge-engine-canonical-json.ts);
 *   manifestKey  = sha256 hex of JCS(manifest);
 *   generationId = "g" + generationSequence + "-" + manifestKey[0:12].
 *
 * The legacy study-content `revision` is NEVER a key (it excludes titles and rule text); source ids / hashes are
 * provenance fields of a manifest entry only.
 */

import { createHash } from "node:crypto";
import { keCanonicalJson } from "@kpss/contracts";
import type { DeliveryManifest } from "./model.js";

const SHA256_HEX = /^[0-9a-f]{64}$/;

export function isSha256Hex(value: unknown): value is string {
  return typeof value === "string" && SHA256_HEX.test(value);
}

/** Lowercase hex sha256 of the UTF-8 bytes of a text. */
export function sha256HexOfText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Lowercase hex sha256 of raw bytes (exactly what is on disk — a BOM or any other byte counts). */
export function sha256HexOfBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The canonical (JCS) text of a JSON value — exactly the bytes an artifact / manifest file holds. */
export function canonicalText(value: unknown): string {
  return keCanonicalJson(value);
}

/** sha256(JCS(body)). Throws `KeCanonicalJsonError` for a value outside the JSON data model. */
export function artifactKeyOf(body: unknown): string {
  return sha256HexOfText(canonicalText(body));
}

/** sha256(JCS(manifest)). */
export function manifestKeyOf(manifest: DeliveryManifest): string {
  return sha256HexOfText(canonicalText(manifest));
}

/** `"g" + generationSequence + "-" + manifestKey[0:12]`. */
export function generationIdOf(generationSequence: number, manifestKey: string): string {
  if (!Number.isSafeInteger(generationSequence) || generationSequence < 0) {
    throw new RangeError(`generationSequence must be a non-negative integer, got ${generationSequence}`);
  }
  if (!isSha256Hex(manifestKey)) throw new RangeError("manifestKey must be 64 lowercase hex characters");
  return `g${generationSequence}-${manifestKey.slice(0, 12)}`;
}
