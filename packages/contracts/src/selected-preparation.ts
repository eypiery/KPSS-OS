/**
 * @fileoverview Node RUNTIME validators of the W3-F `preparation.getSelectedPreparation` v1 query
 * (`contracts/schema/queries/preparation.get-selected-preparation.v1.json`), added for its first Node consumer — the
 * W3-N2 flag-gated BFF selected-Preparation adapter (src/lib, module `selected-preparation.ts`).
 *
 * Shapes are the GENERATED ones; this module only validates untrusted wire payloads (tolerant reader: every required
 * field strict, unknown fields ignored) and classifies the typed failure. It derives, repairs or defaults nothing.
 */

import type { GetSelectedPreparationFailureCode, GetSelectedPreparationResponse, Preparation, PreparationOrigin } from "./generated/index.js";

export const PREPARATION_ORIGINS = ["migration_baseline", "user_created"] as const satisfies readonly PreparationOrigin[];

export const SELECTED_PREPARATION_FAILURE_CODES = ["NO_SELECTED_PREPARATION"] as const satisfies readonly GetSelectedPreparationFailureCode[];

/** The taxonomy category the typed failure travels under (neutral contract: NOT_FOUND). */
export const SELECTED_PREPARATION_FAILURE_CATEGORY = "NOT_FOUND" as const;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
// scalars.v1 IsoDateTime (RFC 3339 date-time with a required offset)
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:?\d{2})$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

/** A Spring `ApiError`-shaped body with a bounded, non-empty `code` and `category` (the repository's error taxonomy). */
function isPlatformApiError(value: unknown): value is { code: string; category: string } {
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

/** True iff `value` is a contract-valid shared Preparation (six required fields, strict UUIDs, known origin). */
export function isPreparation(value: unknown): value is Preparation {
  return (
    isPlainObject(value) &&
    isUuid(value.id) &&
    isUuid(value.userId) &&
    isUuid(value.examVersionId) &&
    isUuid(value.curriculumVersionId) &&
    typeof value.origin === "string" &&
    (PREPARATION_ORIGINS as readonly string[]).includes(value.origin) &&
    typeof value.createdAt === "string" &&
    ISO_DATE_TIME_RE.test(value.createdAt) &&
    !Number.isNaN(Date.parse(value.createdAt))
  );
}

/** True iff `value` is a contract-valid `GetSelectedPreparationResponse` (`{ preparation }`). */
export function isGetSelectedPreparationResponse(value: unknown): value is GetSelectedPreparationResponse {
  return isPlainObject(value) && isPreparation(value.preparation);
}

/**
 * The typed failure an error body carries, or `null`: only a standard `ApiError` whose `code` is exactly
 * `NO_SELECTED_PREPARATION` under the `NOT_FOUND` category. A bare `NOT_FOUND` (wrong URL, absent route) is NOT it.
 */
export function selectedPreparationFailureOf(body: unknown): GetSelectedPreparationFailureCode | null {
  if (!isPlatformApiError(body)) return null;
  return body.code === "NO_SELECTED_PREPARATION" && body.category === SELECTED_PREPARATION_FAILURE_CATEGORY ? "NO_SELECTED_PREPARATION" : null;
}
