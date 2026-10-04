/**
 * @fileoverview Node RUNTIME validators of the W4-C `preparation.getMigratedBaselinePreparation` v1 query
 * (`contracts/schema/queries/preparation.get-migrated-baseline-preparation.v1.json`; MIGRATION_ROADMAP §M13.4).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones
 * (`generated.GetMigratedBaselinePreparationRequest` / `…Response` / `…FailureCode`) — nothing is hand-copied here.
 * What generated types cannot do is validate an untrusted wire payload at runtime, and the Node consumers have no
 * `ajv` dependency; so this module is the small, strict runtime counterpart (same role and pattern as
 * `study-session-changed-events.ts` for W4-A), parity-locked to the schema and the golden fixture in
 * `src/__tests__/migrated-baseline-preparation-guard.test.ts`.
 *
 * Reader policy = the contract's `tolerant-reader`: every REQUIRED field and invariant is strict (strict UUIDs, the
 * constant `migration_baseline` origin), while unknown additional fields are tolerated and ignored.
 *
 * This module adds no authority and no behaviour: it validates data. It never derives, repairs or defaults a value.
 */

import type {
  GetMigratedBaselinePreparationFailureCode,
  GetMigratedBaselinePreparationRequest,
  GetMigratedBaselinePreparationResponse,
  MigratedBaselinePreparationOrigin,
} from "./generated/index.js";

/** The one provenance this query can ever return (the constrained `origin` of the response). */
export const MIGRATED_BASELINE_PREPARATION_ORIGIN: MigratedBaselinePreparationOrigin = "migration_baseline";

/** The typed failures of the query (neutral `GetMigratedBaselinePreparationFailureCode`). */
export const MIGRATED_BASELINE_PREPARATION_FAILURE_CODES = ["NO_MIGRATED_BASELINE_PREPARATION", "MIGRATION_BASELINE_INTEGRITY_VIOLATION"] as const;

/**
 * The category of the repository's canonical error taxonomy each typed failure travels under (neutral contract:
 * NO_MIGRATED_BASELINE_PREPARATION → NOT_FOUND, MIGRATION_BASELINE_INTEGRITY_VIOLATION → CONFLICT).
 */
export const MIGRATED_BASELINE_PREPARATION_FAILURE_CATEGORIES = {
  NO_MIGRATED_BASELINE_PREPARATION: "NOT_FOUND",
  MIGRATION_BASELINE_INTEGRITY_VIOLATION: "CONFLICT",
} as const satisfies Record<GetMigratedBaselinePreparationFailureCode, string>;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True iff `value` is a valid `GetMigratedBaselinePreparationRequest`: an object whose `userId` is a strict UUID. */
export function isGetMigratedBaselinePreparationRequest(value: unknown): value is GetMigratedBaselinePreparationRequest {
  return isPlainObject(value) && isUuid(value.userId);
}

/**
 * True iff `value` is a valid `GetMigratedBaselinePreparationResponse`: strict UUID `userId` and `preparationId`, and
 * `origin` exactly `migration_baseline` (a `user_created` Preparation is unrepresentable). Extra fields are tolerated.
 */
export function isGetMigratedBaselinePreparationResponse(value: unknown): value is GetMigratedBaselinePreparationResponse {
  return (
    isPlainObject(value) &&
    isUuid(value.userId) &&
    isUuid(value.preparationId) &&
    value.origin === MIGRATED_BASELINE_PREPARATION_ORIGIN
  );
}

/** True iff `value` is one of the query's typed failure codes. */
export function isMigratedBaselinePreparationFailureCode(value: unknown): value is GetMigratedBaselinePreparationFailureCode {
  return typeof value === "string" && (MIGRATED_BASELINE_PREPARATION_FAILURE_CODES as readonly string[]).includes(value);
}

/**
 * The Spring platform's canonical error envelope (`ApiError`), reduced to the fields a consumer needs to CLASSIFY a failure:
 * the stable `code` and the taxonomy `category`. It is the repository's error taxonomy, not part of this neutral contract;
 * other fields (`message`, `requestId`, `timestamp`, `details`) are tolerated and deliberately not interpreted.
 */
export interface PlatformApiErrorBody {
  readonly code: string;
  readonly category: string;
}

/** True iff `value` is a Spring `ApiError`-shaped body carrying a bounded, non-empty `code` and `category`. */
export function isPlatformApiError(value: unknown): value is PlatformApiErrorBody {
  return (
    isPlainObject(value) &&
    typeof value.code === "string" &&
    value.code.length >= 1 &&
    value.code.length <= 128 &&
    typeof value.category === "string" &&
    value.category.length >= 1 &&
    value.category.length <= 64
  );
}

/**
 * The typed migrated-baseline failure an error body carries, or `null`. A failure counts ONLY when the body is a
 * standard `ApiError` whose `code` is exactly one of the contract's codes AND whose `category` is the category that code
 * travels under — a generic `NOT_FOUND` (a wrong URL, an absent route) or an untyped `CONFLICT` is NOT a typed failure.
 */
export function migratedBaselineFailureOf(body: unknown): GetMigratedBaselinePreparationFailureCode | null {
  if (!isPlatformApiError(body) || !isMigratedBaselinePreparationFailureCode(body.code)) return null;
  return MIGRATED_BASELINE_PREPARATION_FAILURE_CATEGORIES[body.code] === body.category ? body.code : null;
}
