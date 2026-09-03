/**
 * @fileoverview M38 Migration Observability Signal Types & Privacy Policies.
 *
 * Implements the canonical signal model specified in MIGRATION_ROADMAP §M38:
 * - 17 canonical migration signals with explicit implementation status
 * - Strict cardinality & privacy lock (zero user_id / preparation_id / business IDs)
 * - Integration with canonical M8 MigrationState vocabulary
 * - Integration with canonical C4 Reconciliation MismatchKind vocabulary
 */

import { MIGRATION_STATES } from "../types";
import { MISMATCH_KINDS } from "../reconciliation/types";

/**
 * Implementation readiness status for migration signals (Wave 0 requirement).
 *
 * CURRENTLY_EMITTABLE: Real, current repository substrates exist to emit this signal today.
 * FUTURE_SUBSTRATE_REQUIRED: The signal is defined, but its corresponding future substrate
 * (e.g. CDC watermarks, partition runners, write fences) does not exist in Wave 0.
 * Fake zeros or fabricated values are strictly forbidden.
 */
export type SignalImplementationStatus =
  | "CURRENTLY_EMITTABLE"
  | "FUTURE_SUBSTRATE_REQUIRED";

/** Telemetry metric and event types. */
export type SignalType = "gauge" | "counter" | "histogram" | "event";

/** Criticality classification for operational alerts and cutover gates. */
export type SignalCriticality = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

/**
 * The 17 Canonical M38 Migration Signals (MIGRATION_ROADMAP §M38).
 */
export const CANONICAL_M38_SIGNALS = [
  "migration.backfill.progress",
  "migration.source.watermark",
  "migration.target.watermark",
  "migration.tail.lag",
  "migration.reconciliation.mismatch.count",
  "migration.reconciliation.unresolved.age",
  "migration.shadow.comparison",
  "migration.cutover.traffic_pct",
  "migration.fallback_pct",
  "migration.legacy.writes_rejected",
  "migration.queue.lag",
  "migration.relay.lag",
  "migration.target.error_rate",
  "migration.target.latency",
  "migration.authority_state",
  "migration.delete_resurrection.violations",
  "migration.isolation.failures",
] as const;

export type MigrationSignalName = (typeof CANONICAL_M38_SIGNALS)[number];

/** Machine-readable descriptor for a registered M38 migration signal. */
export interface MigrationSignalDescriptor {
  readonly name: MigrationSignalName;
  readonly type: SignalType;
  readonly status: SignalImplementationStatus;
  readonly criticality: SignalCriticality;
  readonly description: string;
  readonly allowedDimensions: readonly string[];
  readonly unit?: string;
  readonly substrateRequirement?: string;
}

/**
 * FORBIDDEN DIMENSION NAMES (M38 Privacy & Cardinality Lock).
 * Never allow raw identifiers or unbounded entities to enter metric keys.
 */
export const FORBIDDEN_DIMENSION_PATTERNS = [
  /^user_?id$/i,
  /^prep(aration)?_?id$/i,
  /^record_?id$/i,
  /^request_?id$/i,
  /^corr(elation)?_?id$/i,
  /^causation_?id$/i,
  /^trace_?id$/i,
  /^sess(ion)?_?id$/i,
  /^row_?id$/i,
  /^question_?id$/i,
  /^task_?id$/i,
  /^exam_?id$/i,
  /^email$/i,
  /^token$/i,
  /^secret$/i,
  /^password$/i,
  /^content$/i,
  /^message$/i,
  /^raw_?value$/i,
  /^diff$/i,
  /^payload$/i,
  /^body$/i,
] as const;

/** Canonical UUID v4 pattern to prevent UUID values in dimensions. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Simple email pattern to prevent emails in dimension values. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class MigrationSignalValidationError extends Error {
  constructor(message: string) {
    super(`[MigrationSignalValidation] ${message}`);
    this.name = "MigrationSignalValidationError";
  }
}

export class FutureSubstrateRequiredError extends Error {
  constructor(signalName: MigrationSignalName, substrate: string) {
    super(
      `[MigrationSignal] Cannot emit signal "${signalName}" in Wave 0: required substrate is not yet provisioned (${substrate}). Do not fabricate fake production values.`,
    );
    this.name = "FutureSubstrateRequiredError";
  }
}

/**
 * Validates dimension labels against cardinality and privacy restrictions.
 */
export function validateSignalDimensions(
  signalName: MigrationSignalName,
  dimensions: Record<string, unknown>,
  allowedDimensions: readonly string[],
): void {
  for (const [key, value] of Object.entries(dimensions)) {
    // 1. Check for forbidden dimension keys
    for (const pattern of FORBIDDEN_DIMENSION_PATTERNS) {
      if (pattern.test(key)) {
        throw new MigrationSignalValidationError(
          `Dimension "${key}" is forbidden by M38 cardinality & privacy policy on signal "${signalName}".`,
        );
      }
    }

    // 2. Check if dimension key is in the allowed dimensions whitelist
    if (!allowedDimensions.includes(key)) {
      throw new MigrationSignalValidationError(
        `Dimension "${key}" is not in the allowed dimensions whitelist for "${signalName}". Allowed: [${allowedDimensions.join(", ")}]`,
      );
    }

    // 3. Dimension values must be primitive strings, numbers, or booleans
    const valType = typeof value;
    if (valType !== "string" && valType !== "number" && valType !== "boolean") {
      throw new MigrationSignalValidationError(
        `Dimension "${key}" value must be a primitive (string, number, boolean); received ${valType}. Raw rows/objects are forbidden.`,
      );
    }

    if (typeof value === "string") {
      // 4. Value length limit
      if (value.length > 128) {
        throw new MigrationSignalValidationError(
          `Dimension "${key}" value exceeds maximum length of 128 characters.`,
        );
      }

      // 5. Value must not contain arbitrary UUIDs
      if (UUID_PATTERN.test(value)) {
        throw new MigrationSignalValidationError(
          `Dimension "${key}" contains an arbitrary UUID ("${value}"), which violates M38 cardinality policy. Use normalized template scopes.`,
        );
      }

      // 6. Value must not contain an email address
      if (EMAIL_PATTERN.test(value)) {
        throw new MigrationSignalValidationError(
          `Dimension "${key}" contains an email address, which violates M38 privacy policy.`,
        );
      }

      // 7. Context validation
      if (key === "context") {
        if (!/^[a-z0-9-_]+$/i.test(value)) {
          throw new MigrationSignalValidationError(
            `Context dimension "${value}" contains invalid characters.`,
          );
        }
      }

      // 8. Authority state validation
      if (key === "authority_state") {
        if (!(MIGRATION_STATES as readonly string[]).includes(value)) {
          throw new MigrationSignalValidationError(
            `authority_state dimension "${value}" is not a canonical M8 MigrationState. Must be one of: [${MIGRATION_STATES.join(", ")}].`,
          );
        }
      }

      // 9. Mismatch kind validation
      if (key === "mismatch_kind") {
        if (!(MISMATCH_KINDS as readonly string[]).includes(value)) {
          throw new MigrationSignalValidationError(
            `mismatch_kind dimension "${value}" is not a canonical C4 MismatchKind. Must be one of: [${MISMATCH_KINDS.join(", ")}].`,
          );
        }
      }

      // 10. Comparison result validation
      if (key === "comparison_result") {
        if (value !== "MATCH" && value !== "MISMATCH") {
          throw new MigrationSignalValidationError(
            `comparison_result dimension must be "MATCH" or "MISMATCH", received "${value}".`,
          );
        }
      }
    }
  }
}
