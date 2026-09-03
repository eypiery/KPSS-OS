/**
 * @fileoverview Hard Safety Guards for Database Restore Validation (W0-G6).
 *
 * Requirements:
 * 1. Hard protection against accidental production restoration (fail-closed).
 * 2. Refusal of known production project references and domains.
 * 3. Refusal of source = target restore.
 * 4. Explicit scratch/test opt-in requirement (KPSS_SCRATCH_RESTORE_CONFIRM=true).
 * 5. Complete credential redaction in all log messages and reports.
 */

import type { RestoreTargetConfig } from "./types";

/**
 * Known production Supabase project reference(s) (Red Team C-07 invariant).
 */
export const KNOWN_PRODUCTION_PROJECT_REFS = new Set<string>([
  "kqovzwfxnwrjhzqddpoc",
]);

export class RestoreSafetyViolationError extends Error {
  constructor(message: string) {
    super(`RESTORE_SAFETY_VIOLATION: ${message}`);
    this.name = "RestoreSafetyViolationError";
  }
}

/**
 * Redacts credentials (passwords, tokens) from a database connection string.
 * Example:
 * postgres://postgres:Secret123@db.example.com:5432/db -> postgres://postgres:***@db.example.com:5432/db
 */
export function redactConnectionUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "[UNDEFINED]";

  try {
    const parsed = new URL(rawUrl);
    if (parsed.password) {
      parsed.password = "***";
    }
    return parsed.toString();
  } catch {
    // If not a standard URL, use safe regex replacement
    return rawUrl.replace(/(:\/\/)([^:@\s]+):([^@\s]+)@/g, "$1$2:***@");
  }
}

/**
 * Validates that the destination target is strictly an authorized SCRATCH or TEST database,
 * and cannot accidentally touch production.
 */
export function assertSafeScratchDestination(
  targetUrl: string | undefined,
  sourceUrl?: string,
): void {
  if (!targetUrl || targetUrl.trim().length === 0) {
    throw new RestoreSafetyViolationError("Target database URL is empty or undefined.");
  }

  const trimmedTarget = targetUrl.trim();

  // 1. Source = Target equality check
  if (sourceUrl && trimmedTarget === sourceUrl.trim()) {
    throw new RestoreSafetyViolationError(
      `Source and Target URLs are identical (${redactConnectionUrl(sourceUrl)}). Refusing self-restoration.`,
    );
  }

  // 2. Production project reference scan
  const lowerTarget = trimmedTarget.toLowerCase();
  for (const prodRef of KNOWN_PRODUCTION_PROJECT_REFS) {
    if (lowerTarget.includes(prodRef)) {
      throw new RestoreSafetyViolationError(
        `Target connection string contains known production project reference '${prodRef}'. Refusing to proceed.`,
      );
    }
  }

  // 3. Fallback DATABASE_URL check: If target equals process.env.DATABASE_URL
  const prodEnvDb = process.env.DATABASE_URL;
  if (prodEnvDb && trimmedTarget === prodEnvDb.trim()) {
    throw new RestoreSafetyViolationError(
      "Target URL matches production DATABASE_URL. Refusing to restore into primary production database.",
    );
  }

  // 4. Allowed scratch patterns check
  // Live external targets must contain explicit scratch / test indicators or run on localhost
  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmedTarget);
  } catch {
    throw new RestoreSafetyViolationError("Target URL is not a valid URI format.");
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  const isLocalhost =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local");

  const hasScratchMarker =
    pathname.includes("scratch") ||
    pathname.includes("test") ||
    hostname.includes("test") ||
    hostname.includes("scratch");

  if (!isLocalhost && !hasScratchMarker) {
    throw new RestoreSafetyViolationError(
      `Target host '${hostname}' and database '${pathname}' lack explicit scratch/test markers. ` +
        "Target must be localhost or contain 'test'/'scratch' in host/dbname.",
    );
  }
}

/**
 * Validates the full restore configuration, ensuring explicit opt-in and fail-closed safety.
 */
export function validateRestoreConfig(
  config: RestoreTargetConfig,
  sourceUrl?: string,
): void {
  // 1. Check explicit opt-in confirmation
  const envOptIn = process.env.KPSS_SCRATCH_RESTORE_CONFIRM === "true";
  if (!config.confirmScratchOptIn && !envOptIn) {
    throw new RestoreSafetyViolationError(
      "Explicit scratch restore confirmation missing. " +
        "Must set confirmScratchOptIn: true or KPSS_SCRATCH_RESTORE_CONFIRM=true.",
    );
  }

  // 2. If target is scratch_postgres, validate the connection URL
  if (config.destinationKind === "scratch_postgres") {
    assertSafeScratchDestination(config.connectionUrl, sourceUrl);
  }
}
