/**
 * @fileoverview W10-T — the stable operation identity of an AI tool call (WAVE10 §4 W10-T, D-W10-8).
 *
 * `operationId` = an RFC 9562 §5.5 name-based UUID (version 5, SHA-1) of the name `threadId:assistantTurnId:callIndex`
 * under the fixed random namespace {@link TOOL_OPERATION_NAMESPACE}. Hand-rolled with `node:crypto` (ai-api takes no
 * `uuid` dependency): the same assistant turn and call index always give the same id, so a retry after an ambiguous
 * timeout re-sends the SAME id and the owner commits at most once (the owner deduplicates by it).
 *
 * The namespace is a random constant drawn once for this purpose (version 4); it is not derived from any domain string.
 */

import { createHash } from "node:crypto";

/** The fixed namespace of every tool operation id (a random v4 UUID, drawn once; never change it: ids would move). */
export const TOOL_OPERATION_NAMESPACE = "d6262b9e-81cd-477c-825a-f49cff3fcd7a" as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A programming error of the caller (a malformed namespace or call coordinate). Never carries user content. */
export class OperationIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationIdentityError";
  }
}

function uuidBytes(uuid: string): Buffer {
  if (!UUID_RE.test(uuid)) throw new OperationIdentityError("A name-based UUID namespace must be a UUID.");
  return Buffer.from(uuid.replace(/-/g, ""), "hex");
}

function formatUuid(bytes: Buffer): string {
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * RFC 9562 §5.5: SHA-1 over the 16 namespace bytes followed by the UTF-8 name; the first 16 digest bytes, with the
 * version nibble set to 5 (octet 6) and the variant bits set to `10` (octet 8). Lowercase canonical text form.
 */
export function nameBasedUuidV5(namespace: string, name: string): string {
  const digest = createHash("sha1").update(uuidBytes(namespace)).update(Buffer.from(name, "utf8")).digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return formatUuid(bytes);
}

export interface ToolCallCoordinates {
  readonly threadId: string;
  readonly assistantTurnId: string;
  /** The zero-based index of the tool call inside the assistant turn. */
  readonly callIndex: number;
}

/** The operation id of one tool call: v5 of `threadId:assistantTurnId:callIndex` under {@link TOOL_OPERATION_NAMESPACE}. */
export function deriveToolOperationId(coordinates: ToolCallCoordinates): string {
  const { threadId, assistantTurnId, callIndex } = coordinates;
  if (typeof threadId !== "string" || threadId.length === 0 || threadId.includes(":")) {
    throw new OperationIdentityError("A tool call needs a non-empty thread id without ':'.");
  }
  if (typeof assistantTurnId !== "string" || assistantTurnId.length === 0 || assistantTurnId.includes(":")) {
    throw new OperationIdentityError("A tool call needs a non-empty assistant turn id without ':'.");
  }
  if (!Number.isSafeInteger(callIndex) || callIndex < 0) {
    throw new OperationIdentityError("A tool call index must be a non-negative integer.");
  }
  return nameBasedUuidV5(TOOL_OPERATION_NAMESPACE, `${threadId}:${assistantTurnId}:${callIndex}`);
}
