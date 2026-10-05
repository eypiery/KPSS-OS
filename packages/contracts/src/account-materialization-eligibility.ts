/**
 * @fileoverview Node RUNTIME validators of the W4-G `account.getMaterializationEligibility` v1 query
 * (`contracts/schema/queries/account.get-materialization-eligibility.v1.json`; MIGRATION_ROADMAP §M40.1, §M32).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones
 * (`GetMaterializationEligibilityRequest` / `…Response` / `…FailureCode`) — nothing is hand-copied here. Generated
 * types cannot validate an untrusted wire payload at runtime, so this module is the small, strict runtime counterpart,
 * parity-locked to the schema and the golden fixture in `src/__tests__/account-materialization-eligibility-guard.test.ts`.
 *
 * Reader policy = the contract's `tolerant-reader`: every REQUIRED field and invariant is strict (strict UUIDs, the
 * constant `eligible: true`), while unknown additional fields are tolerated and ignored.
 *
 * This module adds no authority and no behaviour: it validates data. It never derives, repairs or defaults a value.
 */

import type {
  GetMaterializationEligibilityFailureCode,
  GetMaterializationEligibilityRequest,
  GetMaterializationEligibilityResponse,
} from "./generated/index.js";

/** The typed failures of the query (neutral `GetMaterializationEligibilityFailureCode`). */
export const MATERIALIZATION_ELIGIBILITY_FAILURE_CODES = ["MATERIALIZATION_NOT_ELIGIBLE", "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED"] as const;

/**
 * The category of the repository's canonical error taxonomy each typed failure travels under (neutral contract:
 * MATERIALIZATION_NOT_ELIGIBLE → CONFLICT, MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED → NOT_FOUND).
 */
export const MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES = {
  MATERIALIZATION_NOT_ELIGIBLE: "CONFLICT",
  MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED: "NOT_FOUND",
} as const satisfies Record<GetMaterializationEligibilityFailureCode, string>;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True iff `value` is a valid `GetMaterializationEligibilityRequest`: an object whose `userId` is a strict UUID. */
export function isGetMaterializationEligibilityRequest(value: unknown): value is GetMaterializationEligibilityRequest {
  return isPlainObject(value) && isUuid(value.userId);
}

/**
 * True iff `value` is a valid `GetMaterializationEligibilityResponse`: a strict UUID `userId` and `eligible` exactly
 * `true` (a negative success is unrepresentable). Extra fields are tolerated.
 */
export function isGetMaterializationEligibilityResponse(value: unknown): value is GetMaterializationEligibilityResponse {
  return isPlainObject(value) && isUuid(value.userId) && value.eligible === true;
}

/** True iff `value` is one of the query's typed failure codes. */
export function isMaterializationEligibilityFailureCode(value: unknown): value is GetMaterializationEligibilityFailureCode {
  return typeof value === "string" && (MATERIALIZATION_ELIGIBILITY_FAILURE_CODES as readonly string[]).includes(value);
}

/** True iff `value` is an error-envelope body carrying a bounded, non-empty string `code` and `category` (other fields tolerated). */
function hasCodeAndCategory(value: unknown): value is { code: string; category: string } {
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
 * The typed materialization-eligibility failure an error body carries, or `null`. A failure counts ONLY when the body's
 * `code` is exactly one of the contract's codes AND its `category` is the category that code travels under — a generic
 * `NOT_FOUND` or an untyped `CONFLICT` is NOT a typed failure.
 */
export function materializationEligibilityFailureOf(body: unknown): GetMaterializationEligibilityFailureCode | null {
  if (!hasCodeAndCategory(body) || !isMaterializationEligibilityFailureCode(body.code)) return null;
  return MATERIALIZATION_ELIGIBILITY_FAILURE_CATEGORIES[body.code] === body.category ? body.code : null;
}
