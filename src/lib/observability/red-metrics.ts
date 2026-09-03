/**
 * @fileoverview Core / BFF RED (Rate, Errors, Duration) metrics interface.
 *
 * Provides Core / Next.js BFF server paths with access to the canonical
 * dependency-free RED metrics primitive from @kpss/service-core.
 *
 * Compliant with:
 * - PLATFORM_ARCHITECTURE §O8-§O11 (Observability & Metrics)
 * - MIGRATION_ROADMAP §M9.2 (Pre-cutover Error-rate & Latency Baseline)
 *
 * Strict safety rules:
 * - No user_id, preparation_id, or high-cardinality labels
 * - Bounded dimensions only (service, operation, method, statusClass)
 * - Monotonic duration measurement via performance.now()
 * - Deterministic JSON baseline snapshots
 */

export {
  classifyStatusCode,
  createRedMetricsMiddleware,
  DEFAULT_LATENCY_BUCKETS_MS,
  getDefaultRedRegistry,
  getRedMetricsSnapshot,
  instrumentRouteHandler,
  normalizeMethod,
  normalizeOperation,
  recordRedMetric,
  RedMetricsRegistry,
  resetRedMetrics,
  validateObservationLabels,
  withRedMetrics,
  type HttpMethod,
  type LatencyHistogramSnapshot,
  type MethodBreakdownSnapshot,
  type OperationMetricsSnapshot,
  type RedMetricsSnapshot,
  type RedObservation,
  type ServiceMetricsSnapshot,
  type StatusClass,
} from "@kpss/service-core";
