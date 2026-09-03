/**
 * @fileoverview Unit tests for Common RED Metrics Primitive (@kpss/service-core).
 *
 * Proves the core RED metric invariants:
 * 1. Successful request increments request count
 * 2. Failing request increments request + error count
 * 3. Duration is recorded with monotonic precision and histogram buckets
 * 4. Route/operation names are bounded and normalized (UUIDs, numeric IDs)
 * 5. Dynamic IDs do not become metric labels
 * 6. user_id / preparation_id cannot appear as dimensions (throws on violation)
 * 7. Arbitrary error messages do not become metric labels
 * 8. Representative Node service (settings-api) records RED observations
 * 9. Snapshots are deterministic in structure
 * 10. No G5 migration signals are introduced
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  RedMetricsRegistry,
  classifyStatusCode,
  normalizeOperation,
  validateObservationLabels,
  withRedMetrics,
  createRedMetricsMiddleware,
} from "../red-metrics.js";

describe("W0-G4a: Common RED Metrics Primitive", () => {
  let registry: RedMetricsRegistry;

  beforeEach(() => {
    registry = new RedMetricsRegistry();
  });

  describe("1. Request Rate & Error Count Invariants", () => {
    it("successful request increments request count and leaves error count at 0", () => {
      registry.record({
        service: "settings-api",
        operation: "/api/v1/settings",
        method: "GET",
        statusClass: "2xx",
        durationMs: 12.5,
      });

      const snapshot = registry.getSnapshot();
      const svc = snapshot.services["settings-api"];
      expect(svc).toBeDefined();
      expect(svc.totalRequests).toBe(1);
      expect(svc.totalErrors).toBe(0);
      expect(svc.errorRate).toBe(0);

      const op = svc.operations["/api/v1/settings"];
      expect(op.totalRequests).toBe(1);
      expect(op.totalErrors).toBe(0);
      expect(op.errorRate).toBe(0);
      expect(op.methods["GET"].totalRequests).toBe(1);
      expect(op.methods["GET"].totalErrors).toBe(0);
      expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
    });

    it("failing request increments both request count and error count", () => {
      registry.record({
        service: "settings-api",
        operation: "/api/v1/settings",
        method: "PATCH",
        statusClass: "4xx",
        durationMs: 8.2,
      });

      registry.record({
        service: "settings-api",
        operation: "/api/v1/settings",
        method: "PATCH",
        statusClass: "5xx",
        durationMs: 25.1,
      });

      const snapshot = registry.getSnapshot();
      const op = snapshot.services["settings-api"].operations["/api/v1/settings"];
      expect(op.totalRequests).toBe(2);
      expect(op.totalErrors).toBe(2);
      expect(op.errorRate).toBe(1.0);
      expect(op.methods["PATCH"].statusClasses["4xx"]).toBe(1);
      expect(op.methods["PATCH"].statusClasses["5xx"]).toBe(1);
    });

    it("calculates accurate composite error rate for mixed success and failures", () => {
      // 3 successes, 1 client error (4xx), 1 server error (5xx)
      for (let i = 0; i < 3; i++) {
        registry.record({
          service: "core-bff",
          operation: "/api/ai-coach/ask",
          method: "POST",
          statusClass: "2xx",
          durationMs: 45,
        });
      }
      registry.record({
        service: "core-bff",
        operation: "/api/ai-coach/ask",
        method: "POST",
        statusClass: "4xx",
        durationMs: 10,
      });
      registry.record({
        service: "core-bff",
        operation: "/api/ai-coach/ask",
        method: "POST",
        statusClass: "5xx",
        durationMs: 100,
      });

      const snapshot = registry.getSnapshot();
      const op = snapshot.services["core-bff"].operations["/api/ai-coach/ask"];
      expect(op.totalRequests).toBe(5);
      expect(op.totalErrors).toBe(2);
      expect(op.errorRate).toBe(0.4); // 2 / 5 = 0.4
    });
  });

  describe("2. Duration & Monotonic Latency Histogram", () => {
    it("records min, max, total, count, avg, and cumulative histogram buckets", () => {
      const durations = [4, 15, 45, 120, 800];
      for (const d of durations) {
        registry.record({
          service: "planner-api",
          operation: "/api/v1/tasks",
          method: "GET",
          statusClass: "2xx",
          durationMs: d,
        });
      }

      const snapshot = registry.getSnapshot();
      const dur = snapshot.services["planner-api"].operations["/api/v1/tasks"].duration;

      expect(dur.count).toBe(5);
      expect(dur.minMs).toBe(4);
      expect(dur.maxMs).toBe(800);
      expect(dur.totalMs).toBe(984);
      expect(dur.avgMs).toBe(196.8);

      // Cumulative histogram check
      // bucket 5: only 4ms -> 1
      expect(dur.buckets["5"]).toBe(1);
      // bucket 10: only 4ms -> 1
      expect(dur.buckets["10"]).toBe(1);
      // bucket 25: 4, 15 -> 2
      expect(dur.buckets["25"]).toBe(2);
      // bucket 50: 4, 15, 45 -> 3
      expect(dur.buckets["50"]).toBe(3);
      // bucket 250: 4, 15, 45, 120 -> 4
      expect(dur.buckets["250"]).toBe(4);
      // bucket 1000: all 5 <= 800 -> 5
      expect(dur.buckets["1000"]).toBe(5);
    });

    it("withRedMetrics accurately measures async operation duration monotonically", async () => {
      const res = await withRedMetrics(
        {
          service: "test-service",
          operation: "slow_op",
          method: "ACTION",
          registry,
        },
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 25));
          return 42;
        },
      );

      expect(res).toBe(42);

      const snapshot = registry.getSnapshot();
      const op = snapshot.services["test-service"].operations["slow_op"];
      expect(op.totalRequests).toBe(1);
      expect(op.duration.count).toBe(1);
      // Must be at least 20ms given 25ms timeout
      expect(op.duration.minMs).toBeGreaterThanOrEqual(15);
    });

    it("withRedMetrics records 5xx on thrown error and rethrows", async () => {
      await expect(
        withRedMetrics(
          {
            service: "test-service",
            operation: "failing_op",
            registry,
          },
          async () => {
            throw new Error("Simulated database timeout");
          },
        ),
      ).rejects.toThrow("Simulated database timeout");

      const snapshot = registry.getSnapshot();
      const op = snapshot.services["test-service"].operations["failing_op"];
      expect(op.totalRequests).toBe(1);
      expect(op.totalErrors).toBe(1);
      expect(op.methods["ACTION"].statusClasses["5xx"]).toBe(1);
    });
  });

  describe("3. Cardinality Control & Forbidden Label Defense", () => {
    it("normalizes UUIDs in route paths to :id to prevent high cardinality", () => {
      const path1 = "/api/v1/users/550e8400-e29b-41d4-a716-446655440000/settings";
      const path2 = "/api/v1/users/7c9e6679-7425-40de-944b-e07fc1f90ae7/settings";

      const norm1 = normalizeOperation(path1);
      const norm2 = normalizeOperation(path2);

      expect(norm1).toBe("/api/v1/users/:id/settings");
      expect(norm2).toBe("/api/v1/users/:id/settings");
      expect(norm1).toBe(norm2);
    });

    it("normalizes numeric IDs in route paths to :id", () => {
      const path1 = "/api/v1/tasks/123";
      const path2 = "/api/v1/tasks/456";

      expect(normalizeOperation(path1)).toBe("/api/v1/tasks/:id");
      expect(normalizeOperation(path2)).toBe("/api/v1/tasks/:id");
    });

    it("strips query parameters from operation names", () => {
      const pathWithQuery = "/api/v1/settings?tab=general&user_id=123";
      expect(normalizeOperation(pathWithQuery)).toBe("/api/v1/settings");
    });

    it("forbids user_id and preparation_id from appearing as metric labels", () => {
      expect(() => {
        validateObservationLabels({
          service: "core",
          operation: "get",
          user_id: "12345",
        });
      }).toThrow(/forbidden high-cardinality dimension 'user_id'/i);

      expect(() => {
        validateObservationLabels({
          service: "core",
          operation: "get",
          preparation_id: "prep-1",
        });
      }).toThrow(/forbidden high-cardinality dimension 'preparation_id'/i);

      expect(() => {
        validateObservationLabels({
          service: "core",
          operation: "get",
          sessionId: "sess-99",
        });
      }).toThrow(/forbidden high-cardinality dimension 'sessionId'/i);

      expect(() => {
        validateObservationLabels({
          service: "core",
          operation: "get",
          token: "secret-token",
        });
      }).toThrow(/forbidden high-cardinality dimension 'token'/i);
    });

    it("does not allow arbitrary error messages as metric labels", () => {
      // The status class classifier strictly maps HTTP status codes or status strings
      expect(classifyStatusCode(200)).toBe("2xx");
      expect(classifyStatusCode(201)).toBe("2xx");
      expect(classifyStatusCode(400)).toBe("4xx");
      expect(classifyStatusCode(401)).toBe("4xx");
      expect(classifyStatusCode(403)).toBe("4xx");
      expect(classifyStatusCode(404)).toBe("4xx");
      expect(classifyStatusCode(429)).toBe("4xx");
      expect(classifyStatusCode(500)).toBe("5xx");
      expect(classifyStatusCode(503)).toBe("5xx");
      expect(classifyStatusCode(null)).toBe("error");

      // An error message passed to label validation is rejected if named 'error' or 'message'
      expect(() => {
        validateObservationLabels({
          service: "core",
          operation: "get",
          message: "Internal server error: DB query failed at table users",
        });
      }).toThrow(/forbidden high-cardinality dimension/i);
    });
  });

  describe("4. Deterministic Baseline Snapshot Output", () => {
    it("produces deterministic, sorted, serializable baseline snapshots", () => {
      registry.record({
        service: "settings-api",
        operation: "/api/v1/settings",
        method: "GET",
        statusClass: "2xx",
        durationMs: 5.5,
      });

      registry.record({
        service: "analytics-api",
        operation: "/api/v1/insights",
        method: "GET",
        statusClass: "2xx",
        durationMs: 12.0,
      });

      const formatted = registry.formatBaselineSnapshot({ pretty: true });
      const parsed = JSON.parse(formatted);

      expect(parsed.timestamp).toBeDefined();
      expect(Object.keys(parsed.services)).toEqual(["analytics-api", "settings-api"]);
      expect(parsed.services["settings-api"].totalRequests).toBe(1);
      expect(parsed.services["analytics-api"].totalRequests).toBe(1);
    });

    it("proves NO G5 migration signals are present in snapshot", () => {
      registry.record({
        service: "core-bff",
        operation: "/api/test",
        method: "GET",
        statusClass: "2xx",
        durationMs: 10,
      });

      const snapshotString = registry.formatBaselineSnapshot();

      const forbiddenG5Signals = [
        "migration.backfill.progress",
        "migration.source.watermark",
        "migration.target.watermark",
        "migration.tail.lag",
        "migration.reconciliation.mismatch.count",
        "migration.shadow.comparison",
        "migration.cutover.traffic_pct",
        "migration.fallback_pct",
        "migration.legacy.writes_rejected",
        "migration.queue.lag",
        "migration.relay.lag",
        "migration.authority_state",
        "migration.delete_resurrection.violations",
        "migration.isolation.failures",
      ];

      for (const signal of forbiddenG5Signals) {
        expect(snapshotString).not.toContain(signal);
      }
    });
  });

  describe("5. HTTP Server Middleware Integration", () => {
    it("createRedMetricsMiddleware captures request status and duration", async () => {
      const middleware = createRedMetricsMiddleware({
        serviceName: "mock-service",
        registry,
      });

      const mockCtx = {
        pathname: "/api/v1/resource/550e8400-e29b-41d4-a716-446655440000",
        method: "GET",
        res: { statusCode: 200 },
      };

      await middleware(mockCtx, async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      const snapshot = registry.getSnapshot();
      const svc = snapshot.services["mock-service"];
      expect(svc).toBeDefined();
      expect(svc.totalRequests).toBe(1);

      // Path was normalized
      expect(svc.operations["/api/v1/resource/:id"]).toBeDefined();
      expect(svc.operations["/api/v1/resource/:id"].duration.count).toBe(1);
      expect(svc.operations["/api/v1/resource/:id"].duration.minMs).toBeGreaterThanOrEqual(5);
    });
  });
});
