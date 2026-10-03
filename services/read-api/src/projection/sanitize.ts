/**
 * @fileoverview Bounded, secret-safe reason text for the quarantine
 * `error_message` column (W4-B). It must never carry passwords, database URLs,
 * `Authorization` / JWT material or an unbounded stack trace. Same discipline as
 * the Progress outbox `last_error`, re-implemented here on purpose: this package
 * imports nothing from `progress-api`.
 */

/** Matches the CHECK the L4 migration installs on `projection_quarantine.error_message`. */
export const MAX_REASON_LENGTH = 500;

const REDACTIONS: readonly [RegExp, string][] = [
  [/\bpostgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db-url]"],
  [/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted-token]"],
  [/\bauthorization\s*[:=]\s*\S+/gi, "authorization=[redacted]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
  [/\b(?:password|passwd|pwd|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "credential=[redacted]"],
];

/** Collapse whitespace, strip known secret shapes, then hard-truncate. Pure, deterministic, never throws. */
export function sanitizeReason(raw: unknown): string {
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
  for (const [re, replacement] of REDACTIONS) text = text.replace(re, replacement);
  if (text.length > MAX_REASON_LENGTH) text = `${text.slice(0, MAX_REASON_LENGTH - 1)}…`;
  return text.length > 0 ? text : "unknown error";
}
