import { randomUUID } from "node:crypto";
import { isValidRequestId, HEADER_REQUEST_ID } from "@kpss/contracts";

/**
 * Resolves a request ID from incoming headers or generates a new secure UUID v4.
 * Enforces length <= 64, alphanumeric + hyphen/underscore characters.
 */
export function resolveRequestId(incomingHeader?: string | string[] | null): string {
  if (!incomingHeader) {
    return randomUUID();
  }

  const rawValue = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  if (!rawValue) {
    return randomUUID();
  }

  const trimmed = rawValue.trim();
  if (isValidRequestId(trimmed)) {
    return trimmed;
  }

  // If incoming request ID is invalid (e.g. malicious characters or oversized), generate a new safe UUID
  return randomUUID();
}

/**
 * Attaches the request ID to an outgoing HTTP response headers dictionary or object.
 */
export function attachRequestId(
  headers: Record<string, string | number | readonly string[]>,
  requestId: string
): void {
  headers[HEADER_REQUEST_ID] = requestId;
}
