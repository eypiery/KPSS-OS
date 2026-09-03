/**
 * @fileoverview Integration tests for Core and Service RED Metrics (W0-G4a).
 *
 * Verifies:
 * 1. Core representative path (src/app/api/ai-coach/ask/route.ts) records RED observations:
 *    - Request observed
 *    - Status class classified (4xx on unauthenticated)
 *    - Monotonic duration recorded
 *    - Normalized bounded operation label ("/api/ai-coach/ask")
 *    - Zero user/token labels
 * 2. Standalone Node service representative path (settings-api) records RED observations:
 *    - Request observed through HttpServer middleware
 *    - Success (2xx on /health and /meta)
 *    - Failure (4xx on unauthenticated /v1/settings)
 *    - Duration measured with performance.now()
 * 3. In-process baseline snapshot format is deterministic and machine-readable.
 * 4. Zero G5 migration signals exist.
 */

import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from "vitest";
import * as serverAuth from "@/lib/supabase/server";
import {
  RedMetricsRegistry,
  resetRedMetrics,
  getRedMetricsSnapshot,
} from "../red-metrics";
import { POST as aiCoachAskPost } from "@/app/api/ai-coach/ask/route";
import { createSettingsApp, type SettingsAppInstance } from "../../../../services/settings-api/src/app";
import { InMemorySettingsRepository } from "../../../../services/settings-api/src/adapters/in-memory-settings-repository";
import { TestTokenVerifier } from "@kpss/service-core";

describe("W0-G4a: Core & Service Representative RED Instrumentation", () => {
  let settingsApp: SettingsAppInstance;
  let settingsRepo: InMemorySettingsRepository;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let serviceRegistry: RedMetricsRegistry;

  const USER_ID = "11111111-aaaa-4000-8000-000000000001";
  const VALID_TOKEN = "test-valid-jwt-token-settings";
  const TEST_SERVICE_SECRET = "test-settings-service-secret-g4a";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(VALID_TOKEN, {
      sub: USER_ID,
      email: "student_g4a@kpss.test",
      role: "authenticated",
    });

    settingsRepo = new InMemorySettingsRepository();
    // Pre-seed user settings so authenticated GET returns 200
    await settingsRepo.createDefaultSettings(USER_ID, {
      examDate: "2026-09-20",
      targetNetTotal: 85,
    });

    serviceRegistry = new RedMetricsRegistry();

    settingsApp = createSettingsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-settings-api",
        serviceSecret: TEST_SERVICE_SECRET,
      },
      verifier: testVerifier,
      repository: settingsRepo,
      metricsRegistry: serviceRegistry,
    });

    const { port } = await settingsApp.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (settingsApp) {
      await settingsApp.close();
    }
  });

  beforeEach(() => {
    resetRedMetrics();
    serviceRegistry.reset();
    vi.restoreAllMocks();
  });

  describe("A. Core Representative Path: /api/ai-coach/ask Route Handler", () => {
    it("records RED metrics on unauthenticated request (401 client failure)", async () => {
      vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);

      const request = new Request("http://localhost:3000/api/ai-coach/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Hello AI Coach" }),
      });

      const response = await aiCoachAskPost(request);
      expect(response.status).toBe(401);

      const snapshot = getRedMetricsSnapshot();
      const coreSvc = snapshot.services["core-bff"];
      expect(coreSvc).toBeDefined();
      expect(coreSvc.totalRequests).toBe(1);
      expect(coreSvc.totalErrors).toBe(1);
      expect(coreSvc.errorRate).toBe(1.0);

      const op = coreSvc.operations["/api/ai-coach/ask"];
      expect(op).toBeDefined();
      expect(op.totalRequests).toBe(1);
      expect(op.totalErrors).toBe(1);
      expect(op.methods["POST"].statusClasses["4xx"]).toBe(1);

      // Duration must be recorded
      expect(op.duration.count).toBe(1);
      expect(op.duration.totalMs).toBeGreaterThan(0);
      expect(op.duration.minMs).toBeGreaterThan(0);
    });

    it("ensures Core RED metrics labels contain ZERO high-cardinality values", async () => {
      vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);

      const request = new Request("http://localhost:3000/api/ai-coach/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Test query" }),
      });

      await aiCoachAskPost(request);

      const snapshot = getRedMetricsSnapshot();
      const rawJson = JSON.stringify(snapshot);

      // Verify no dynamic request details or sensitive values leaked into dimensions
      expect(rawJson).not.toContain("student_g4a@kpss.test");
      expect(rawJson).not.toContain("Test query");
      expect(rawJson).not.toContain("Hello AI Coach");
      expect(rawJson).not.toContain("user_id");
      expect(rawJson).not.toContain("preparation_id");
    });
  });

  describe("B. Representative Standalone Service: settings-api", () => {
    it("records successful request (2xx) through service RED middleware", async () => {
      const res = await fetch(`${serverUrl}/health`);
      expect(res.status).toBe(200);

      const snapshot = serviceRegistry.getSnapshot();
      const svc = snapshot.services["kpss-settings-api"];
      expect(svc).toBeDefined();
      expect(svc.totalRequests).toBe(1);
      expect(svc.totalErrors).toBe(0);

      const op = svc.operations["/health"];
      expect(op).toBeDefined();
      expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
      expect(op.duration.count).toBe(1);
      expect(op.duration.totalMs).toBeGreaterThan(0);
    });

    it("records authenticated success vs unauthenticated failure", async () => {
      // 1. Authenticated GET /v1/settings -> 200
      const authRes = await fetch(`${serverUrl}/v1/settings`, {
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      });
      expect(authRes.status).toBe(200);

      // 2. Unauthenticated GET /v1/settings -> 401
      const unauthRes = await fetch(`${serverUrl}/v1/settings`, {
        headers: { Authorization: "Bearer invalid-bad-token" },
      });
      expect(unauthRes.status).toBe(401);

      const snapshot = serviceRegistry.getSnapshot();
      const op = snapshot.services["kpss-settings-api"].operations["/v1/settings"];
      expect(op).toBeDefined();
      expect(op.totalRequests).toBe(2);
      expect(op.totalErrors).toBe(1);
      expect(op.errorRate).toBe(0.5); // 1 error out of 2 requests
      expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
      expect(op.methods["GET"].statusClasses["4xx"]).toBe(1);
      expect(op.duration.count).toBe(2);
    });
  });

  describe("C. Machine-Readable Baseline Snapshot Capability", () => {
    it("exposes structured JSON baseline format separating capability from production data", () => {
      const formatted = serviceRegistry.formatBaselineSnapshot({ pretty: true });
      expect(typeof formatted).toBe("string");

      const parsed = JSON.parse(formatted);
      expect(parsed).toHaveProperty("timestamp");
      expect(parsed).toHaveProperty("services");

      // Verify structure is strictly typed and deterministic
      for (const [svcName, svcData] of Object.entries(parsed.services)) {
        expect(typeof svcName).toBe("string");
        const data = svcData as { totalRequests: number; totalErrors: number; errorRate: number; operations: Record<string, unknown> };
        expect(typeof data.totalRequests).toBe("number");
        expect(typeof data.totalErrors).toBe("number");
        expect(typeof data.errorRate).toBe("number");
        expect(typeof data.operations).toBe("object");
      }
    });

    it("verifies NO G5 migration signals are introduced", () => {
      const snapshot = serviceRegistry.formatBaselineSnapshot();
      const forbiddenG5 = [
        "migration.backfill.progress",
        "migration.source.watermark",
        "migration.target.watermark",
        "migration.tail.lag",
        "migration.reconciliation.mismatch.count",
        "migration.shadow.comparison",
      ];
      for (const signal of forbiddenG5) {
        expect(snapshot).not.toContain(signal);
      }
    });
  });
});
