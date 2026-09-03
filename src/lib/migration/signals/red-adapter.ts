/**
 * @fileoverview RED Metrics Derivation Adapter for Migration Signals (W0-G5).
 *
 * Provides a clean adapter deriving:
 * - migration.target.error_rate
 * - migration.target.latency
 * from the accepted common RED metrics primitive (@kpss/service-core) without
 * duplicating latency/request storage.
 *
 * WAVE 0 INVARIANT:
 * Cross-runtime target traffic does not exist yet in Wave 0 (target Spring/Go runtimes
 * are not provisioned for production traffic).
 * If no traffic is recorded for a service, this adapter returns `null` rather than
 * fabricating zero or fake numbers.
 */

import {
  type RedMetricsRegistry,
  getDefaultRedRegistry,
  type LatencyHistogramSnapshot,
} from "../../observability/red-metrics";

export interface TargetRedDerivedMetrics {
  service: string;
  totalRequests: number;
  totalErrors: number;
  errorRate: number;
  latency: LatencyHistogramSnapshot;
}

/**
 * Derives target error rate and latency statistics directly from the common RED store.
 * Returns null if no real request traffic exists for the target service (never fabricates).
 */
export function deriveTargetRedMetrics(
  serviceName: string,
  registry?: RedMetricsRegistry,
): TargetRedDerivedMetrics | null {
  const reg = registry ?? getDefaultRedRegistry();
  const snapshot = reg.getSnapshot();
  const svc = snapshot.services[serviceName];

  if (!svc || svc.totalRequests === 0) {
    return null;
  }

  // Combine latencies across operations for the service
  let totalCount = 0;
  let totalMs = 0;
  let minMs = Infinity;
  let maxMs = 0;
  const buckets: Record<string, number> = {};

  for (const op of Object.values(svc.operations)) {
    totalCount += op.duration.count;
    totalMs += op.duration.totalMs;
    if (op.duration.minMs < minMs) minMs = op.duration.minMs;
    if (op.duration.maxMs > maxMs) maxMs = op.duration.maxMs;

    for (const [bucketStr, count] of Object.entries(op.duration.buckets)) {
      buckets[bucketStr] = (buckets[bucketStr] ?? 0) + count;
    }
  }

  const combinedLatency: LatencyHistogramSnapshot = {
    count: totalCount,
    totalMs,
    minMs: minMs === Infinity ? 0 : minMs,
    maxMs,
    avgMs: totalCount > 0 ? totalMs / totalCount : 0,
    buckets,
  };

  return {
    service: serviceName,
    totalRequests: svc.totalRequests,
    totalErrors: svc.totalErrors,
    errorRate: svc.errorRate,
    latency: combinedLatency,
  };
}
