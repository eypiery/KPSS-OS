/**
 * @fileoverview Endpoints & Internal Auth Isolation Suite for AI Coach Persistence.
 * Verifies HTTP routing, JWT user scoping, and service secret protection.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createAiApp, type AiAppInstance } from "../app.js";
import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import type { TokenVerifier, TokenVerificationResult } from "@kpss/contracts";

class MockTokenVerifier implements TokenVerifier {
  public async verifyToken(token: string): Promise<TokenVerificationResult> {
    if (token === "token-user-a") {
      return {
        valid: true,
        claims: { sub: "11111111-1111-4111-8111-111111111111", role: "authenticated" },
      };
    }
    if (token === "token-user-b") {
      return {
        valid: true,
        claims: { sub: "22222222-2222-4222-8222-222222222222", role: "authenticated" },
      };
    }
    return { valid: false, error: "Invalid token" };
  }
}

describe("AI Coach Persistence API Endpoints & Auth", () => {
  let app: AiAppInstance;
  let repo: InMemoryAiPersistenceRepository;
  let baseUrl: string;

  const testSecret = "test-ai-service-secret-12345";
  const userAId = "11111111-1111-4111-8111-111111111111";

  beforeAll(async () => {
    repo = new InMemoryAiPersistenceRepository();
    app = createAiApp({
      config: {
        fakeAiEnabled: true,
        serviceSecret: testSecret,
      },
      verifier: new MockTokenVerifier(),
      repo,
    });

    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  // ==========================================================================
  // THREAD HTTP ENDPOINTS
  // ==========================================================================

  describe("User Thread Routes (/v1/threads)", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await fetch(`${baseUrl}/v1/threads`, { method: "GET" });
      expect(res.status).toBe(401);
    });

    it("creates and retrieves a thread for authenticated user", async () => {
      // POST /v1/threads
      const createRes = await fetch(`${baseUrl}/v1/threads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-user-a",
        },
        body: JSON.stringify({ title: "Tarih Konuşması" }),
      });

      expect(createRes.status).toBe(200);
      const created = (await createRes.json()) as { id: string; title: string; userId: string };
      expect(created.id).toBeDefined();
      expect(created.title).toBe("Tarih Konuşması");
      expect(created.userId).toBe(userAId);

      // GET /v1/threads/:id
      const getRes = await fetch(`${baseUrl}/v1/threads/${created.id}`, {
        method: "GET",
        headers: { Authorization: "Bearer token-user-a" },
      });
      expect(getRes.status).toBe(200);
      const fetched = (await getRes.json()) as { id: string; title: string };
      expect(fetched.title).toBe("Tarih Konuşması");
    });

    it("enforces cross-user isolation on thread access (User B gets 404 for User A thread)", async () => {
      // Create thread for User A
      const createRes = await fetch(`${baseUrl}/v1/threads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-user-a",
        },
        body: JSON.stringify({ title: "User A Gizli Konuşma" }),
      });
      const created = (await createRes.json()) as { id: string };

      // User B tries to read User A thread -> 404
      const readRes = await fetch(`${baseUrl}/v1/threads/${created.id}`, {
        method: "GET",
        headers: { Authorization: "Bearer token-user-b" },
      });
      expect(readRes.status).toBe(404);

      // User B tries to append message to User A thread -> 404
      const appendRes = await fetch(`${baseUrl}/v1/threads/${created.id}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-user-b",
        },
        body: JSON.stringify({ role: "user", content: "Yetkisiz deneme" }),
      });
      expect(appendRes.status).toBe(404);
    });

    it("appends and lists messages within a thread", async () => {
      // Create thread
      const createRes = await fetch(`${baseUrl}/v1/threads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-user-a",
        },
        body: JSON.stringify({ title: "Mesajlaşma Testi" }),
      });
      const thread = (await createRes.json()) as { id: string };

      // Append message
      const msgRes = await fetch(`${baseUrl}/v1/threads/${thread.id}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-user-a",
        },
        body: JSON.stringify({ role: "user", content: "Selam koç" }),
      });
      expect(msgRes.status).toBe(200);

      // List messages
      const listRes = await fetch(`${baseUrl}/v1/threads/${thread.id}/messages`, {
        method: "GET",
        headers: { Authorization: "Bearer token-user-a" },
      });
      expect(listRes.status).toBe(200);
      const data = (await listRes.json()) as { items: Array<{ content: string }> };
      expect(data.items).toHaveLength(1);
      expect(data.items[0].content).toBe("Selam koç");
    });
  });

  // ==========================================================================
  // INTERNAL SYSTEM ROUTES & SERVICE AUTH
  // ==========================================================================

  describe("Internal Service Routes (/v1/internal/ai)", () => {
    it("rejects internal routes without x-service-auth header", async () => {
      const res = await fetch(`${baseUrl}/v1/internal/ai/usage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userAId,
          provider: "nvidia",
          model: "test",
          latencyMs: 100,
          status: "success",
        }),
      });
      expect(res.status).toBe(403);
    });

    it("rejects internal routes with invalid service secret", async () => {
      const res = await fetch(`${baseUrl}/v1/internal/ai/usage`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-auth": "wrong-secret",
        },
        body: JSON.stringify({
          userId: userAId,
          provider: "nvidia",
          model: "test",
          latencyMs: 100,
          status: "success",
        }),
      });
      expect(res.status).toBe(403);
    });

    it("allows recording usage with valid x-service-auth", async () => {
      const res = await fetch(`${baseUrl}/v1/internal/ai/usage`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-auth": testSecret,
        },
        body: JSON.stringify({
          userId: userAId,
          provider: "nvidia",
          model: "meta/llama-3.3-70b-instruct",
          latencyMs: 250,
          status: "success",
          inputTokens: 120,
          outputTokens: 60,
          totalTokens: 180,
        }),
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as { id: string; userId: string; totalTokens: number };
      expect(data.id).toBeDefined();
      expect(data.userId).toBe(userAId);
      expect(data.totalTokens).toBe(180);
    });

    it("allows querying usage summary with valid x-service-auth", async () => {
      const res = await fetch(`${baseUrl}/v1/internal/ai/usage-summary?userId=${userAId}`, {
        method: "GET",
        headers: {
          "x-service-auth": testSecret,
        },
      });
      expect(res.status).toBe(200);
      const summary = (await res.json()) as { totalRequests: number; totalTokens: number };
      expect(summary.totalRequests).toBeGreaterThanOrEqual(1);
      expect(summary.totalTokens).toBeGreaterThanOrEqual(180);
    });

    it("allows checking and consuming rate limit via internal route", async () => {
      const res = await fetch(`${baseUrl}/v1/internal/ai/rate-limit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-auth": testSecret,
        },
        body: JSON.stringify({
          userId: userAId,
          maxPerMinute: 10,
          maxPerHour: 60,
        }),
      });
      expect(res.status).toBe(200);
      const result = (await res.json()) as { allowed: boolean; minuteCount: number };
      expect(result.allowed).toBe(true);
      expect(result.minuteCount).toBe(1);
    });

    it("allows creating, reading, appending messages, and deleting threads via internal routes with service auth", async () => {
      // 1. Create thread
      const createRes = await fetch(`${baseUrl}/v1/internal/ai/threads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-auth": testSecret,
        },
        body: JSON.stringify({
          userId: userAId,
          title: "Sistem Tarafından Oluşturulan Başlık",
        }),
      });
      expect(createRes.status).toBe(200);
      const thread = (await createRes.json()) as { id: string; title: string; userId: string };
      expect(thread.id).toBeDefined();
      expect(thread.title).toBe("Sistem Tarafından Oluşturulan Başlık");
      expect(thread.userId).toBe(userAId);

      // 2. Append message
      const msgRes = await fetch(`${baseUrl}/v1/internal/ai/threads/${thread.id}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-auth": testSecret,
        },
        body: JSON.stringify({
          userId: userAId,
          role: "user",
          content: "Sistem mesajı içeriği",
        }),
      });
      expect(msgRes.status).toBe(200);

      // 3. Get thread messages
      const msgsRes = await fetch(`${baseUrl}/v1/internal/ai/threads/${thread.id}/messages?userId=${userAId}`, {
        method: "GET",
        headers: {
          "x-service-auth": testSecret,
        },
      });
      expect(msgsRes.status).toBe(200);
      const msgsData = (await msgsRes.json()) as { items: Array<{ content: string }> };
      expect(msgsData.items).toHaveLength(1);
      expect(msgsData.items[0].content).toBe("Sistem mesajı içeriği");

      // 4. List threads
      const listRes = await fetch(`${baseUrl}/v1/internal/ai/threads?userId=${userAId}`, {
        method: "GET",
        headers: {
          "x-service-auth": testSecret,
        },
      });
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as { threads: Array<{ id: string }> };
      expect(listData.threads.some((t) => t.id === thread.id)).toBe(true);

      // 5. Delete thread
      const delRes = await fetch(`${baseUrl}/v1/internal/ai/threads/${thread.id}?userId=${userAId}`, {
        method: "DELETE",
        headers: {
          "x-service-auth": testSecret,
        },
      });
      expect(delRes.status).toBe(200);
    });
  });
});
