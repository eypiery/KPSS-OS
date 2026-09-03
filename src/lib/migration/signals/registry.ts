/**
 * @fileoverview Canonical M38 Migration Signal Registry.
 *
 * Implements the machine-readable descriptor catalog for all 17 M38 signals.
 * Explicitly separates CURRENTLY_EMITTABLE signals from FUTURE_SUBSTRATE_REQUIRED
 * signals to prevent fake zeros or fabricated metrics.
 */

import {
  CANONICAL_M38_SIGNALS,
  type MigrationSignalDescriptor,
  type MigrationSignalName,
} from "./types";

export const M38_SIGNAL_REGISTRY: Record<MigrationSignalName, MigrationSignalDescriptor> = {
  "migration.backfill.progress": {
    name: "migration.backfill.progress",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "MEDIUM",
    description: "Percentage of data partitions or batches backfilled from legacy to target datastore.",
    allowedDimensions: ["context", "scope"],
    unit: "percent",
    substrateRequirement: "Backfill partition runner & state tracking pipeline (Wave 1+).",
  },
  "migration.source.watermark": {
    name: "migration.source.watermark",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "MEDIUM",
    description: "Latest source database LSN or CDC replication sequence watermark.",
    allowedDimensions: ["context", "scope"],
    unit: "sequence",
    substrateRequirement: "Source CDC pipeline / replication publisher (Wave 1+).",
  },
  "migration.target.watermark": {
    name: "migration.target.watermark",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "MEDIUM",
    description: "Highest processed source watermark ingested by the target replication consumer.",
    allowedDimensions: ["context", "scope"],
    unit: "sequence",
    substrateRequirement: "Target CDC ingestion consumer (Wave 1+).",
  },
  "migration.tail.lag": {
    name: "migration.tail.lag",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "HIGH",
    description: "Replication lag between source write watermark and target consumer watermark in milliseconds.",
    allowedDimensions: ["context", "scope"],
    unit: "milliseconds",
    substrateRequirement: "Replication stream tail evaluator (Wave 1+).",
  },
  "migration.reconciliation.mismatch.count": {
    name: "migration.reconciliation.mismatch.count",
    type: "gauge",
    status: "CURRENTLY_EMITTABLE",
    criticality: "HIGH",
    description: "Count of open discrepancies discovered during reconciliation, partitioned by context, scope, and bounded mismatch kind.",
    allowedDimensions: ["context", "scope", "mismatch_kind"],
    unit: "count",
  },
  "migration.reconciliation.unresolved.age": {
    name: "migration.reconciliation.unresolved.age",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "HIGH",
    description: "Age in seconds of the oldest unexplained reconciliation mismatch awaiting operator resolution.",
    allowedDimensions: ["context", "scope"],
    unit: "seconds",
    substrateRequirement: "Dead-letter reconciliation mismatch queue & triage store (Wave 1+).",
  },
  "migration.shadow.comparison": {
    name: "migration.shadow.comparison",
    type: "event",
    status: "CURRENTLY_EMITTABLE",
    criticality: "HIGH",
    description: "Structured shadow comparison event evaluating MATCH vs MISMATCH rate between legacy and candidate target datasets.",
    allowedDimensions: ["context", "scope", "comparison_mode", "comparison_result"],
    unit: "event",
  },
  "migration.cutover.traffic_pct": {
    name: "migration.cutover.traffic_pct",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "HIGH",
    description: "Percentage of live production user traffic routed to the target service authority during phased cutover.",
    allowedDimensions: ["context"],
    unit: "percent",
    substrateRequirement: "Dynamic traffic routing / weighted load-balancer substrate (Wave 1+).",
  },
  "migration.fallback_pct": {
    name: "migration.fallback_pct",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "CRITICAL",
    description: "Percentage of requests routed to target that fell back to legacy authority due to errors or timeouts.",
    allowedDimensions: ["context"],
    unit: "percent",
    substrateRequirement: "Target runtime circuit breaker & fallback proxy substrate (Wave 1+).",
  },
  "migration.legacy.writes_rejected": {
    name: "migration.legacy.writes_rejected",
    type: "counter",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "CRITICAL",
    description: "Count of mutations rejected by the legacy write fence after authority cutover to target.",
    allowedDimensions: ["context"],
    unit: "count",
    substrateRequirement: "Legacy database / BFF write-fence enforcement middleware (Wave 1+).",
  },
  "migration.queue.lag": {
    name: "migration.queue.lag",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "MEDIUM",
    description: "Message queue backlog depth or worker processing lag for migration background tasks.",
    allowedDimensions: ["context", "queue_name"],
    unit: "messages",
    substrateRequirement: "Production message broker / queue metrics exporter (Wave 1+).",
  },
  "migration.relay.lag": {
    name: "migration.relay.lag",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "HIGH",
    description: "Delay in milliseconds between database commit and message broker dispatch in transactional outbox.",
    allowedDimensions: ["context"],
    unit: "milliseconds",
    substrateRequirement: "Transactional outbox relay publisher service (Wave 1+).",
  },
  "migration.target.error_rate": {
    name: "migration.target.error_rate",
    type: "gauge",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "CRITICAL",
    description: "Target service request error rate derived from the common RED metric model against SLO targets.",
    allowedDimensions: ["context", "service"],
    unit: "ratio",
    substrateRequirement: "Live provisioned target Spring/Go runtime handling live traffic (Wave 1+).",
  },
  "migration.target.latency": {
    name: "migration.target.latency",
    type: "histogram",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "HIGH",
    description: "Target service request latency distribution derived from the common RED metric model.",
    allowedDimensions: ["context", "service"],
    unit: "milliseconds",
    substrateRequirement: "Live provisioned target Spring/Go runtime handling live traffic (Wave 1+).",
  },
  "migration.authority_state": {
    name: "migration.authority_state",
    type: "gauge",
    status: "CURRENTLY_EMITTABLE",
    criticality: "CRITICAL",
    description: "Current M8 canonical migration state of the bounded context (e.g. LEGACY_AUTHORITY, SHADOWING, TARGET_AUTHORITY).",
    allowedDimensions: ["context", "authority_state"],
    unit: "state",
  },
  "migration.delete_resurrection.violations": {
    name: "migration.delete_resurrection.violations",
    type: "counter",
    status: "FUTURE_SUBSTRATE_REQUIRED",
    criticality: "CRITICAL",
    description: "Critical alert counting occurrences where deleted or pending_deletion user data was resurrected during replication/backfill.",
    allowedDimensions: ["context"],
    unit: "count",
    substrateRequirement: "Cross-context tombstone scanner & resurrection detector (Wave 1+).",
  },
  "migration.isolation.failures": {
    name: "migration.isolation.failures",
    type: "counter",
    status: "CURRENTLY_EMITTABLE",
    criticality: "CRITICAL",
    description: "Critical alert counting cross-user or cross-tenant data leakage detected in security isolation verification gates.",
    allowedDimensions: ["context", "check_name"],
    unit: "count",
  },
};

/**
 * Returns the descriptor for an M38 signal. Throws if the signal name is unknown.
 */
export function getSignalDescriptor(name: string): MigrationSignalDescriptor {
  const descriptor = M38_SIGNAL_REGISTRY[name as MigrationSignalName];
  if (!descriptor) {
    throw new Error(`Unknown M38 migration signal: "${name}". Valid signals: [${CANONICAL_M38_SIGNALS.join(", ")}]`);
  }
  return descriptor;
}

/**
 * Returns all 17 canonical signal descriptors.
 */
export function getAllSignalDescriptors(): MigrationSignalDescriptor[] {
  return Object.values(M38_SIGNAL_REGISTRY);
}

/**
 * Returns signals with real, current substrates emittable in Wave 0.
 */
export function getEmittableSignals(): MigrationSignalDescriptor[] {
  return Object.values(M38_SIGNAL_REGISTRY).filter((s) => s.status === "CURRENTLY_EMITTABLE");
}

/**
 * Returns signals requiring future platform substrates.
 */
export function getFutureSignals(): MigrationSignalDescriptor[] {
  return Object.values(M38_SIGNAL_REGISTRY).filter((s) => s.status === "FUTURE_SUBSTRATE_REQUIRED");
}
