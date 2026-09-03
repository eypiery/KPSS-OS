/**
 * @fileoverview Common RED (Rate, Errors, Duration) metrics primitive for KPSS-OS.
 *
 * Architecture & Governance Compliance:
 * - PLATFORM_ARCHITECTURE §O8-§O11 (Observability, Telemetry & Lineage)
 * - MIGRATION_ROADMAP §M9.2 (Pre-cutover Error-rate & Latency Baselines)
 *
 * Safety Invariants:
 * 1. ZERO HIGH-CARDINALITY LABELS:
 *    NEVER allows user_id, preparation_id, record IDs, request IDs, correlation IDs,
 *    session IDs, question IDs, arbitrary URL parameters, learner content, raw error
 *    messages, tokens, or secrets as metric dimensions.
 * 2. BOUNDED DIMENSIONS:
 *    Dimensions are strictly limited to:
 *      - service: normalized service identifier (e.g. "core-bff", "settings-api")
 *      - operation: normalized route/operation name (e.g. "/api/v1/settings", "ai_coach_ask")
 *      - method: HTTP method or "ACTION" (e.g. "GET", "POST", "PATCH", "DELETE")
 *      - statusClass: outcome classification ("2xx", "3xx", "4xx", "5xx", "error", "success")
 * 3. MONOTONIC TIMING:
 *    Durations are always computed using monotonic clocks (performance.now()),
 *    preventing wall-clock drift or skew from distorting latency metrics.
 * 4. DETERMINISTIC BASELINE SNAPSHOTS:
 *    Aggregates requests, errors, error rates, and duration histograms into a stable,
 *    machine-readable format for baseline capture without external telemetry backends.
 * 5. NO G5 MIGRATION SIGNALS:
 *    G5 migration-specific metrics (shadow comparisons, reconciliation mismatch,
 *    watermarks, lag) are strictly excluded and deferred until Wave 0 reconciliation core.
 */

export type HttpMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE"
  | "HEAD"
  | "OPTIONS"
  | "ACTION";

export type StatusClass = "2xx" | "3xx" | "4xx" | "5xx" | "error" | "success";

/**
 * Standard deterministic latency histogram bucket thresholds (in milliseconds).
 */
export const DEFAULT_LATENCY_BUCKETS_MS: readonly number[] = Object.freeze([
  5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
]);

/**
 * High-cardinality label patterns and forbidden key names.
 */
const FORBIDDEN_LABEL_KEYS = new Set([
  "user_id",
  "userid",
  "preparation_id",
  "preparationid",
  "session_id",
  "sessionid",
  "request_id",
  "requestid",
  "correlation_id",
  "correlationid",
  "causation_id",
  "causationid",
  "trace_id",
  "traceid",
  "token",
  "secret",
  "password",
  "email",
  "content",
  "message",
  "question_id",
  "questionid",
]);

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const NUMERIC_ID_IN_PATH = /\/(\d+)(?=\/|$)/g;

/**
 * Normalizes an operation or route path to guarantee bounded cardinality.
 * Strips UUIDs, numeric IDs, query strings, and trailing slashes.
 */
export function normalizeOperation(rawPathOrOperation: string): string {
  if (!rawPathOrOperation || typeof rawPathOrOperation !== "string") {
    return "unknown";
  }

  // Strip query string if present
  let cleaned = rawPathOrOperation.split("?")[0].trim();

  // Replace UUIDs with :id
  cleaned = cleaned.replace(UUID_REGEX, ":id");

  // Replace numeric path segments with :id
  cleaned = cleaned.replace(NUMERIC_ID_IN_PATH, "/:id");

  // Collapse multiple consecutive slashes
  cleaned = cleaned.replace(/\/+/g, "/");

  // Remove trailing slash unless it's just "/"
  if (cleaned.length > 1 && cleaned.endsWith("/")) {
    cleaned = cleaned.slice(0, -1);
  }

  // Hard length boundary to prevent unbounded memory usage
  if (cleaned.length > 128) {
    cleaned = cleaned.slice(0, 128);
  }

  return cleaned || "unknown";
}

/**
 * Normalizes an HTTP method string into bounded method set.
 */
export function normalizeMethod(method?: string): string {
  if (!method || typeof method !== "string") return "UNKNOWN";
  const upper = method.trim().toUpperCase();
  const known = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "ACTION"];
  return known.includes(upper) ? upper : "OTHER";
}

/**
 * Classifies an HTTP status code into standard RED status class.
 */
export function classifyStatusCode(statusCode?: number | null): StatusClass {
  if (typeof statusCode !== "number" || isNaN(statusCode)) return "error";
  if (statusCode >= 200 && statusCode < 300) return "2xx";
  if (statusCode >= 300 && statusCode < 400) return "3xx";
  if (statusCode >= 400 && statusCode < 500) return "4xx";
  if (statusCode >= 500 && statusCode < 600) return "5xx";
  return "error";
}

/**
 * Validates that an observation does not contain high-cardinality or sensitive keys.
 */
export function validateObservationLabels(record: Record<string, unknown>): void {
  for (const key of Object.keys(record)) {
    const lowerKey = key.toLowerCase().replace(/[-_]/g, "");
    if (FORBIDDEN_LABEL_KEYS.has(lowerKey)) {
      throw new Error(
        `RED Metric Safety Violation: forbidden high-cardinality dimension '${key}' is prohibited.`,
      );
    }
  }
}

export interface RedObservation {
  service: string;
  operation: string;
  method?: HttpMethod | string;
  statusClass: StatusClass | string;
  durationMs: number;
}

export interface LatencyHistogramSnapshot {
  count: number;
  totalMs: number;
  minMs: number;
  maxMs: number;
  avgMs: number;
  buckets: Record<string, number>;
}

export interface MethodBreakdownSnapshot {
  totalRequests: number;
  totalErrors: number;
  statusClasses: Record<string, number>;
}

export interface OperationMetricsSnapshot {
  totalRequests: number;
  totalErrors: number;
  errorRate: number;
  methods: Record<string, MethodBreakdownSnapshot>;
  duration: LatencyHistogramSnapshot;
}

export interface ServiceMetricsSnapshot {
  service: string;
  totalRequests: number;
  totalErrors: number;
  errorRate: number;
  operations: Record<string, OperationMetricsSnapshot>;
}

export interface RedMetricsSnapshot {
  timestamp: string;
  services: Record<string, ServiceMetricsSnapshot>;
}

class MutableLatencyHistogram {
  private count = 0;
  private totalMs = 0;
  private minMs = Infinity;
  private maxMs = 0;
  private readonly bucketCounts: Map<number, number>;
  private readonly buckets: readonly number[];

  constructor(buckets: readonly number[] = DEFAULT_LATENCY_BUCKETS_MS) {
    this.buckets = buckets;
    this.bucketCounts = new Map();
    for (const b of buckets) {
      this.bucketCounts.set(b, 0);
    }
  }

  public record(durationMs: number): void {
    const safeDuration = Math.max(0, durationMs);
    this.count++;
    this.totalMs += safeDuration;
    if (safeDuration < this.minMs) this.minMs = safeDuration;
    if (safeDuration > this.maxMs) this.maxMs = safeDuration;

    for (const threshold of this.buckets) {
      if (safeDuration <= threshold) {
        this.bucketCounts.set(threshold, (this.bucketCounts.get(threshold) ?? 0) + 1);
      }
    }
  }

  public toSnapshot(): LatencyHistogramSnapshot {
    const bucketsObj: Record<string, number> = {};
    for (const b of this.buckets) {
      bucketsObj[String(b)] = this.bucketCounts.get(b) ?? 0;
    }

    return {
      count: this.count,
      totalMs: Number(this.totalMs.toFixed(3)),
      minMs: this.count > 0 ? Number(this.minMs.toFixed(3)) : 0,
      maxMs: this.count > 0 ? Number(this.maxMs.toFixed(3)) : 0,
      avgMs: this.count > 0 ? Number((this.totalMs / this.count).toFixed(3)) : 0,
      buckets: bucketsObj,
    };
  }
}

class MutableOperationMetrics {
  public totalRequests = 0;
  public totalErrors = 0;
  public readonly methods = new Map<string, {
    totalRequests: number;
    totalErrors: number;
    statusClasses: Map<string, number>;
  }>();
  public readonly histogram: MutableLatencyHistogram;

  constructor(buckets: readonly number[] = DEFAULT_LATENCY_BUCKETS_MS) {
    this.histogram = new MutableLatencyHistogram(buckets);
  }

  public record(method: string, statusClass: string, durationMs: number): void {
    this.totalRequests++;
    const isError =
      statusClass === "4xx" ||
      statusClass === "5xx" ||
      statusClass === "error";
    if (isError) {
      this.totalErrors++;
    }

    let methodEntry = this.methods.get(method);
    if (!methodEntry) {
      methodEntry = {
        totalRequests: 0,
        totalErrors: 0,
        statusClasses: new Map(),
      };
      this.methods.set(method, methodEntry);
    }

    methodEntry.totalRequests++;
    if (isError) {
      methodEntry.totalErrors++;
    }

    const currentClassCount = methodEntry.statusClasses.get(statusClass) ?? 0;
    methodEntry.statusClasses.set(statusClass, currentClassCount + 1);

    this.histogram.record(durationMs);
  }

  public toSnapshot(): OperationMetricsSnapshot {
    const methodsSnapshot: Record<string, MethodBreakdownSnapshot> = {};
    for (const [m, entry] of this.methods) {
      const statusClassesObj: Record<string, number> = {};
      for (const [sc, count] of entry.statusClasses) {
        statusClassesObj[sc] = count;
      }
      methodsSnapshot[m] = {
        totalRequests: entry.totalRequests,
        totalErrors: entry.totalErrors,
        statusClasses: statusClassesObj,
      };
    }

    const errorRate =
      this.totalRequests > 0
        ? Number((this.totalErrors / this.totalRequests).toFixed(4))
        : 0;

    return {
      totalRequests: this.totalRequests,
      totalErrors: this.totalErrors,
      errorRate,
      methods: methodsSnapshot,
      duration: this.histogram.toSnapshot(),
    };
  }
}

/**
 * In-process, thread-safe RED Metrics Registry.
 */
export class RedMetricsRegistry {
  private readonly services = new Map<string, Map<string, MutableOperationMetrics>>();
  private readonly buckets: readonly number[];

  constructor(options?: { latencyBuckets?: readonly number[] }) {
    this.buckets = options?.latencyBuckets ?? DEFAULT_LATENCY_BUCKETS_MS;
  }

  /**
   * Records a single RED observation.
   */
  public record(obs: RedObservation): void {
    if (!obs || typeof obs !== "object") return;

    // Strict validation to prevent high-cardinality injection
    validateObservationLabels(obs as unknown as Record<string, unknown>);

    const service = (obs.service || "unknown").trim().toLowerCase();
    const operation = normalizeOperation(obs.operation);
    const method = normalizeMethod(obs.method);
    const statusClass = (obs.statusClass || "2xx").trim().toLowerCase();
    const durationMs = typeof obs.durationMs === "number" && !isNaN(obs.durationMs) ? obs.durationMs : 0;

    let serviceOps = this.services.get(service);
    if (!serviceOps) {
      serviceOps = new Map();
      this.services.set(service, serviceOps);
    }

    let opMetrics = serviceOps.get(operation);
    if (!opMetrics) {
      opMetrics = new MutableOperationMetrics(this.buckets);
      serviceOps.set(operation, opMetrics);
    }

    opMetrics.record(method, statusClass, durationMs);
  }

  /**
   * Generates a deterministic, machine-readable snapshot of all recorded metrics.
   */
  public getSnapshot(): RedMetricsSnapshot {
    const servicesSnapshot: Record<string, ServiceMetricsSnapshot> = {};

    // Sort service keys deterministically
    const sortedServices = [...this.services.keys()].sort();
    for (const svc of sortedServices) {
      const opsMap = this.services.get(svc)!;
      let svcTotalRequests = 0;
      let svcTotalErrors = 0;
      const opsSnapshot: Record<string, OperationMetricsSnapshot> = {};

      const sortedOps = [...opsMap.keys()].sort();
      for (const op of sortedOps) {
        const opSnapshot = opsMap.get(op)!.toSnapshot();
        opsSnapshot[op] = opSnapshot;
        svcTotalRequests += opSnapshot.totalRequests;
        svcTotalErrors += opSnapshot.totalErrors;
      }

      const svcErrorRate =
        svcTotalRequests > 0
          ? Number((svcTotalErrors / svcTotalRequests).toFixed(4))
          : 0;

      servicesSnapshot[svc] = {
        service: svc,
        totalRequests: svcTotalRequests,
        totalErrors: svcTotalErrors,
        errorRate: svcErrorRate,
        operations: opsSnapshot,
      };
    }

    return {
      timestamp: new Date().toISOString(),
      services: servicesSnapshot,
    };
  }

  /**
   * Formats the current snapshot as a deterministic JSON string for baseline capture.
   */
  public formatBaselineSnapshot(options: { pretty?: boolean } = {}): string {
    const snapshot = this.getSnapshot();
    return options.pretty
      ? JSON.stringify(snapshot, null, 2)
      : JSON.stringify(snapshot);
  }

  /**
   * Resets all metric aggregations in this registry.
   */
  public reset(): void {
    this.services.clear();
  }
}

/**
 * Global singleton instance for shared process usage.
 */
let globalRegistry: RedMetricsRegistry | null = null;

export function getDefaultRedRegistry(): RedMetricsRegistry {
  if (!globalRegistry) {
    globalRegistry = new RedMetricsRegistry();
  }
  return globalRegistry;
}

export function recordRedMetric(obs: RedObservation): void {
  getDefaultRedRegistry().record(obs);
}

export function getRedMetricsSnapshot(): RedMetricsSnapshot {
  return getDefaultRedRegistry().getSnapshot();
}

export function resetRedMetrics(): void {
  getDefaultRedRegistry().reset();
}

/**
 * Convenience async wrapper to measure any operation with monotonic duration.
 */
export async function withRedMetrics<T>(
  options: {
    service: string;
    operation: string;
    method?: string;
    registry?: RedMetricsRegistry;
  },
  fn: () => Promise<T>,
): Promise<T> {
  const registry = options.registry ?? getDefaultRedRegistry();
  const start = performance.now();
  let statusClass: StatusClass = "2xx";

  try {
    const result = await fn();
    return result;
  } catch (err) {
    statusClass = "5xx";
    throw err;
  } finally {
    const durationMs = performance.now() - start;
    registry.record({
      service: options.service,
      operation: options.operation,
      method: options.method ?? "ACTION",
      statusClass,
      durationMs,
    });
  }
}

/**
 * HTTP Middleware for @kpss/service-core HttpServer.
 * Automatically instruments all route requests entering a Node standalone service.
 */
export function createRedMetricsMiddleware(options: {
  serviceName: string;
  registry?: RedMetricsRegistry;
}): (ctx: {
  pathname: string;
  routeTemplate?: string;
  method: string;
  res: { statusCode?: number };
}, next: () => Promise<void>) => Promise<void> {
  const registry = options.registry ?? getDefaultRedRegistry();

  return async (ctx, next) => {
    const start = performance.now();
    let statusClass: StatusClass = "2xx";

    try {
      await next();
      const code = ctx.res.statusCode ?? 200;
      statusClass = classifyStatusCode(code);
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "statusCode" in err &&
        typeof (err as { statusCode?: unknown }).statusCode === "number"
      ) {
        statusClass = classifyStatusCode((err as { statusCode: number }).statusCode);
      } else {
        statusClass = "5xx";
      }
      throw err;
    } finally {
      const durationMs = performance.now() - start;
      const operation = ctx.routeTemplate ?? normalizeOperation(ctx.pathname);
      registry.record({
        service: options.serviceName,
        operation,
        method: ctx.method,
        statusClass,
        durationMs,
      });
    }
  };
}

/**
 * Next.js App Router Route Handler Wrapper for Core / BFF endpoints.
 */
export function instrumentRouteHandler(
  options: {
    service: string;
    operation: string;
    method?: string;
    registry?: RedMetricsRegistry;
  },
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  const registry = options.registry ?? getDefaultRedRegistry();

  return async (req: Request): Promise<Response> => {
    const start = performance.now();
    let statusClass: StatusClass = "2xx";

    try {
      const response = await handler(req);
      statusClass = classifyStatusCode(response.status);
      return response;
    } catch (err) {
      statusClass = "5xx";
      throw err;
    } finally {
      const durationMs = performance.now() - start;
      registry.record({
        service: options.service,
        operation: options.operation,
        method: options.method ?? req.method ?? "GET",
        statusClass,
        durationMs,
      });
    }
  };
}
