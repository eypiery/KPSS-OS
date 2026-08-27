/**
 * @fileoverview Request correlation and distributed trace context contracts.
 */

export const HEADER_REQUEST_ID = "x-request-id" as const;
export const HEADER_TRACE_ID = "x-trace-id" as const;
export const HEADER_CORRELATION_ID = "x-correlation-id" as const;
export const HEADER_TRACEPARENT = "traceparent" as const;

export interface TraceContext {
  requestId: string;
  traceId?: string;
  parentSpanId?: string;
  sampled?: boolean;
}

/**
 * Validates whether a request ID string is safe and bounded.
 * Criteria: 1-64 characters, alphanumeric, hyphen, underscore only.
 */
export function isValidRequestId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (trimmed.length < 1 || trimmed.length > 64) return false;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
}

/**
 * Sanitizes an incoming request ID header.
 * Returns the valid request ID or null if invalid/unsafe.
 */
export function sanitizeRequestId(id: unknown): string | null {
  if (isValidRequestId(id)) {
    return id.trim();
  }
  return null;
}
