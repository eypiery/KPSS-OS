/**
 * @fileoverview Bounded, secret-safe error text for the M9.4 durable work queue
 * (`work_queue.last_error`) and worker logs. Mirrors the M9.3
 * `events/sanitize-error.ts` convention WITHOUT importing it — that module
 * belongs to the M9.3 outbox path and the two are deliberately decoupled so the
 * `work/` capability stays self-contained for a future package extraction
 * (the same "mirror, don't import" precedent M9.3 itself set vs the Core outbox).
 */

/** Matches the DB CHECK the work-queue migration installs. */
export const MAX_WORK_ERROR_LENGTH = 1000;

const REDACTIONS: readonly [RegExp, string][] = [
  [/\bpostgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db-url]"],
  [/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted-token]"],
  [/\bauthorization\s*[:=]\s*\S+/gi, "authorization=[redacted]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
  [/\b(?:password|passwd|pwd|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "credential=[redacted]"],
];

/**
 * Collapse whitespace, strip known secret shapes, then hard-truncate. Pure,
 * deterministic, never throws. Only the `Error.message` / string form is kept —
 * never a raw stack, never the payload.
 */
export function sanitizeWorkError(raw: unknown): string {
  let text: string;
  if (raw instanceof Error) {
    text = raw.message || raw.name || "Error";
  } else if (typeof raw === "string") {
    text = raw;
  } else {
    try {
      text = JSON.stringify(raw);
    } catch {
      text = "unstringifiable error";
    }
    if (text === undefined) text = String(raw);
  }

  text = text.replace(/\s+/g, " ").trim();
  for (const [re, repl] of REDACTIONS) {
    text = text.replace(re, repl);
  }
  if (text.length > MAX_WORK_ERROR_LENGTH) {
    text = `${text.slice(0, MAX_WORK_ERROR_LENGTH - 1)}…`;
  }
  return text.length > 0 ? text : "unknown error";
}
