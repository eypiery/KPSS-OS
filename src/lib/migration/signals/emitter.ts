/**
 * @fileoverview Safe In-Process Migration Signal Emitter & Collector (W0-G5).
 *
 * Enforces:
 * 1. Strict Cardinality & Privacy Policy: Rejects user_id, preparation_id, UUIDs, secrets.
 * 2. Status Enforcement: Refuses emission of FUTURE_SUBSTRATE_REQUIRED signals without real substrates.
 * 3. M8 Authority State Validation: Enforces canonical MigrationState vocabulary.
 * 4. C4 Reconciliation Integration: Bounded mismatch count emission.
 * 5. Structured Shadow Comparison: MATCH / MISMATCH event collection.
 */

import type { MigrationState } from "../types";
import { isMigrationState } from "../types";
import type { MismatchKind } from "../reconciliation/types";
import { MISMATCH_KINDS } from "../reconciliation/types";
import {
  type MigrationSignalName,
  FutureSubstrateRequiredError,
  MigrationSignalValidationError,
  validateSignalDimensions,
} from "./types";
import {
  M38_SIGNAL_REGISTRY,
  getSignalDescriptor,
  getEmittableSignals,
  getFutureSignals,
} from "./registry";
import {
  type ShadowComparisonEvent,
  ShadowComparisonAccumulator,
  type ShadowComparisonSummary,
} from "./shadow-comparison";

export interface EmittedSignalRecord {
  signal: MigrationSignalName;
  value: number;
  dimensions: Record<string, string | number | boolean>;
  timestamp: string;
}

export interface MigrationSignalsSnapshot {
  timestamp: string;
  authorityStates: Record<string, MigrationState>;
  reconciliationMismatches: Record<string, Record<string, Record<MismatchKind, number>>>;
  shadowComparisons: ShadowComparisonSummary;
  isolationFailures: Record<string, Record<string, number>>;
  registrySummary: {
    totalSignals: number;
    currentlyEmittable: number;
    futureSubstrateRequired: number;
  };
}

export class MigrationSignalEmitter {
  private records: EmittedSignalRecord[] = [];
  private authorityStates = new Map<string, MigrationState>();
  private reconciliationMismatches = new Map<string, Map<string, Map<MismatchKind, number>>>();
  private shadowAccumulator = new ShadowComparisonAccumulator();
  private isolationFailures = new Map<string, Map<string, number>>();

  /**
   * Generic emit method with strict status and dimension checking.
   */
  public emit(
    signalName: MigrationSignalName,
    value: number,
    dimensions: Record<string, string | number | boolean>,
    timestamp?: string,
  ): void {
    const descriptor = getSignalDescriptor(signalName);

    // Enforce: Cannot emit signals requiring future substrates
    if (descriptor.status === "FUTURE_SUBSTRATE_REQUIRED") {
      throw new FutureSubstrateRequiredError(
        signalName,
        descriptor.substrateRequirement ?? "future platform component",
      );
    }

    // Enforce: Validate dimensions against forbidden patterns and allowed whitelist
    validateSignalDimensions(signalName, dimensions, descriptor.allowedDimensions);

    if (typeof value !== "number" || Number.isNaN(value)) {
      throw new MigrationSignalValidationError(`Signal "${signalName}" value must be a valid finite number.`);
    }

    const record: EmittedSignalRecord = {
      signal: signalName,
      value,
      dimensions: { ...dimensions },
      timestamp: timestamp ?? new Date().toISOString(),
    };

    this.records.push(record);
  }

  /**
   * Emits the canonical M8 migration.authority_state for a context.
   */
  public emitAuthorityState(context: string, state: MigrationState): void {
    if (!isMigrationState(state)) {
      throw new MigrationSignalValidationError(
        `Invalid migration state "${state}". Must be one of canonical M8 MigrationState.`,
      );
    }

    this.emit("migration.authority_state", 1, {
      context,
      authority_state: state,
    });

    this.authorityStates.set(context, state);
  }

  /**
   * Emits open reconciliation mismatch counts partitioned by bounded MismatchKind.
   */
  public emitReconciliationMismatches(
    context: string,
    scope: string,
    mismatchesByKind: Partial<Record<MismatchKind, number>>,
  ): void {
    if (!this.reconciliationMismatches.has(context)) {
      this.reconciliationMismatches.set(context, new Map());
    }
    const contextMap = this.reconciliationMismatches.get(context)!;
    if (!contextMap.has(scope)) {
      contextMap.set(scope, new Map());
    }
    const scopeMap = contextMap.get(scope)!;

    for (const kind of MISMATCH_KINDS) {
      const count = mismatchesByKind[kind] ?? 0;
      this.emit("migration.reconciliation.mismatch.count", count, {
        context,
        scope,
        mismatch_kind: kind,
      });
      scopeMap.set(kind, count);
    }
  }

  /**
   * Emits a structured shadow comparison event (MATCH or MISMATCH).
   */
  public emitShadowComparison(event: ShadowComparisonEvent): void {
    this.emit(
      "migration.shadow.comparison",
      event.result === "MATCH" ? 1 : 0,
      {
        context: event.context,
        scope: event.scope,
        comparison_mode: event.mode,
        comparison_result: event.result,
      },
      event.timestamp,
    );

    this.shadowAccumulator.record(event);
  }

  /**
   * Emits isolation failure counts from security verification gates.
   */
  public emitIsolationFailures(context: string, checkName: string, count: number): void {
    this.emit("migration.isolation.failures", count, {
      context,
      check_name: checkName,
    });

    if (!this.isolationFailures.has(context)) {
      this.isolationFailures.set(context, new Map());
    }
    const contextMap = this.isolationFailures.get(context)!;
    contextMap.set(checkName, (contextMap.get(checkName) ?? 0) + count);
  }

  /**
   * Produces a deterministic machine-readable snapshot of all recorded migration signals.
   */
  public getSnapshot(): MigrationSignalsSnapshot {
    const authRecord: Record<string, MigrationState> = {};
    for (const [ctx, state] of this.authorityStates.entries()) {
      authRecord[ctx] = state;
    }

    const mismatchesRecord: Record<string, Record<string, Record<MismatchKind, number>>> = {};
    for (const [ctx, scopeMap] of this.reconciliationMismatches.entries()) {
      mismatchesRecord[ctx] = {};
      for (const [scope, kindMap] of scopeMap.entries()) {
        mismatchesRecord[ctx][scope] = {} as Record<MismatchKind, number>;
        for (const kind of MISMATCH_KINDS) {
          mismatchesRecord[ctx][scope][kind] = kindMap.get(kind) ?? 0;
        }
      }
    }

    const isoRecord: Record<string, Record<string, number>> = {};
    for (const [ctx, checkMap] of this.isolationFailures.entries()) {
      isoRecord[ctx] = {};
      for (const [chk, cnt] of checkMap.entries()) {
        isoRecord[ctx][chk] = cnt;
      }
    }

    return {
      timestamp: new Date().toISOString(),
      authorityStates: authRecord,
      reconciliationMismatches: mismatchesRecord,
      shadowComparisons: this.shadowAccumulator.getSummary(),
      isolationFailures: isoRecord,
      registrySummary: {
        totalSignals: Object.keys(M38_SIGNAL_REGISTRY).length,
        currentlyEmittable: getEmittableSignals().length,
        futureSubstrateRequired: getFutureSignals().length,
      },
    };
  }

  /**
   * Returns all raw emitted signal records.
   */
  public getRecords(): readonly EmittedSignalRecord[] {
    return [...this.records];
  }

  /**
   * Resets all in-process signal state.
   */
  public reset(): void {
    this.records = [];
    this.authorityStates.clear();
    this.reconciliationMismatches.clear();
    this.shadowAccumulator.reset();
    this.isolationFailures.clear();
  }
}

/** Global default singleton instance. */
let defaultEmitter: MigrationSignalEmitter | null = null;

export function getDefaultMigrationSignalEmitter(): MigrationSignalEmitter {
  if (!defaultEmitter) {
    defaultEmitter = new MigrationSignalEmitter();
  }
  return defaultEmitter;
}

export function resetDefaultMigrationSignalEmitter(): void {
  if (defaultEmitter) {
    defaultEmitter.reset();
  }
}
