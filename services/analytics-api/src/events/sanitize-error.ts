/**
 * @fileoverview W4-N Analytics mirror of Progress `events/sanitize-error.ts` — Bounded, secret-safe error text for the Analytics outbox
 * `last_error` column and relay/consumer logs (MIGRATION_ROADMAP §M9.3 Phase 22).
 *
 * `last_error` must never carry passwords, DB URLs, `Authorization` / JWT
 * material or unbounded stack traces. This mirrors the historical Core outbox's
 * `sanitizeOutboxError` (`src/application/outbox.ts`) WITHOUT importing it — that
 * module belongs to the producerless Core outbox and is fenced off from the
 * Analytics relay path.
 */

/** Matches the DB CHECK the Analytics outbox migration installs. */
export const MAX_LAST_ERROR_LENGTH = 500;

const REDACTIONS: readonly [RegExp, string][] = [
  // postgres:// / postgresql:// URLs (with or without credentials)
  [/\bpostgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db-url]"],
  // bearer tokens / Authorization headers
  [/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted-token]"],
  [/\bauthorization\s*[:=]\s*\S+/gi, "authorization=[redacted]"],
  // JWT-shaped triple-segment tokens
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
  // password=... / pwd=... / secret=... key-value pairs
  [/\b(?:password|passwd|pwd|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "credential=[redacted]"],
];

/**
 * Collapse whitespace, strip known secret shapes, then hard-truncate. Pure +
 * deterministic. Never throws.
 */
export function sanitizeOutboxError(raw: unknown): string {
  let text: string;
  if (raw instanceof Error) {
    text = raw.message || raw.name || "Error";
  } else if (typeof raw === "string") {
    text = raw;
  } else {
    try {
      text = String(raw);
    } catch {
      text = "unstringifiable error";
    }
  }

  text = text.replace(/\s+/g, " ").trim();
  for (const [re, repl] of REDACTIONS) {
    text = text.replace(re, repl);
  }
  if (text.length > MAX_LAST_ERROR_LENGTH) {
    text = `${text.slice(0, MAX_LAST_ERROR_LENGTH - 1)}…`;
  }
  return text.length > 0 ? text : "unknown error";
}
