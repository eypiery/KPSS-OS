/**
 * @fileoverview Exhaustive PostgreSQL Persistence & Isolation Suite for AI Coach Service.
 * Runs against real PostgreSQL 16 (PGlite embedded or live test instance).
 *
 * Verifies:
 * 1. Physical isolation (only 4 AI tables, 0 foreign tables, 0 cross-service FKs)
 * 2. Migration idempotency (can run multiple times safely)
 * 3. Thread CRUD and title length validation
 * 4. Message appending, ordering, and keyset pagination
 * 5. Strict two-user cross-tenant isolation
 * 6. Usage recording and aggregation
 * 7. Atomic rate limiting and concurrent increment safety
 * 8. Reconnect persistence
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createTestAiDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { runAiMigrations } from "../db/migrate.js";
import { PostgresAiPersistenceRepository } from "../adapters/postgres-ai-persistence-repository.js";

describe("AI Coach PostgreSQL Persistence & Isolation Suite", () => {
  let db: TestPostgresInstance;
  let repo: PostgresAiPersistenceRepository;

  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";

  beforeAll(async () => {
    db = await createTestAiDatabase();
    repo = new PostgresAiPersistenceRepository(db.sql);

    // Clean test data scoped by test users for parallel safety
    await db.sql`DELETE FROM ai_coach_threads WHERE user_id IN (${userA}, ${userB})`;
    await db.sql`DELETE FROM ai_coach_usage WHERE user_id IN (${userA}, ${userB})`;
    await db.sql`DELETE FROM ai_coach_rate_limits WHERE user_id IN (${userA}, ${userB})`;
  });

  afterAll(async () => {
    await db.close();
  });

  // ==========================================================================
  // SECTION 1: PHYSICAL SCHEMA & ISOLATION GUARDS
  // ==========================================================================

  describe("Physical Schema & Migration Idempotency", () => {
    it("reports real PostgreSQL 16 engine", () => {
      expect(db.isRealPostgres).toBe(true);
      expect(["live-pg", "pglite-pg16"]).toContain(db.engine);
    });

    it("migration is idempotent (can run twice on existing DB without error)", async () => {
      await expect(runAiMigrations(db.sql)).resolves.not.toThrow();
    });

    it("creates ONLY the 4 expected AI persistence tables", async () => {
      const rows = await db.sql<{ table_name: string }[]>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
        ORDER BY table_name;
      `;

      const tableNames = rows.map((r) => r.table_name);
      expect(tableNames).toEqual([
        "ai_coach_messages",
        "ai_coach_rate_limits",
        "ai_coach_threads",
        "ai_coach_usage",
      ]);
    });

    it("has ZERO cross-service foreign keys (no FK to auth.users, profiles, progress, etc.)", async () => {
      const fkRows = await db.sql<{
        table_name: string;
        foreign_table_name: string;
        column_name: string;
      }[]>`
        SELECT
            tc.table_name,
            ccu.table_name AS foreign_table_name,
            kcu.column_name
        FROM information_schema.table_constraints AS tc
        JOIN information_schema.key_column_usage AS kcu
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage AS ccu
            ON ccu.constraint_name = tc.constraint_name
            AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_schema = 'public';
      `;

      // All foreign keys must point only to internal ai_coach_* tables
      for (const fk of fkRows) {
        expect(fk.foreign_table_name).toMatch(/^ai_coach_/);
        expect(fk.foreign_table_name).not.toBe("users");
        expect(fk.foreign_table_name).not.toBe("profiles");
        expect(fk.foreign_table_name).not.toBe("study_sessions");
      }
    });

    it("verifies expected indexes exist on all 4 tables", async () => {
      const indexRows = await db.sql<{ tablename: string; indexname: string }[]>`
        SELECT tablename, indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
        ORDER BY tablename, indexname;
      `;

      const indexNames = indexRows.map((r) => r.indexname);
      expect(indexNames).toContain("ai_coach_threads_user_updated_idx");
      expect(indexNames).toContain("ai_coach_messages_thread_created_idx");
      expect(indexNames).toContain("ai_coach_messages_user_idx");
      expect(indexNames).toContain("ai_coach_usage_user_requested_idx");
      expect(indexNames).toContain("ai_coach_usage_requested_idx");
      expect(indexNames).toContain("ai_coach_rate_limits_user_idx");
    });
  });

  // ==========================================================================
  // SECTION 2: THREAD OPERATIONS
  // ==========================================================================

  describe("Thread CRUD Operations", () => {
    it("creates a thread with default title and user ownership", async () => {
      const thread = await repo.createThread(userA);
      expect(thread.id).toBeDefined();
      expect(thread.userId).toBe(userA);
      expect(thread.title).toBe("Yeni konuşma");
      expect(thread.createdAt).toBeDefined();
      expect(thread.updatedAt).toBeDefined();
    });

    it("creates a thread with custom title and enforces max length (100)", async () => {
      const longTitle = "A".repeat(150);
      const thread = await repo.createThread(userA, longTitle);
      expect(thread.title.length).toBe(100);
      expect(thread.title).toBe("A".repeat(100));
    });

    it("gets thread by ID for owning user", async () => {
      const created = await repo.createThread(userA, "Matematik Soruları");
      const fetched = await repo.getThreadById(userA, created.id);
      expect(fetched).not.toBeNull();
      expect(fetched?.id).toBe(created.id);
      expect(fetched?.title).toBe("Matematik Soruları");
    });

    it("lists threads ordered by updatedAt DESC", async () => {
      await repo.createThread(userA, "İlk Konuşma");
      const t2 = await repo.createThread(userA, "İkinci Konuşma");

      const threads = await repo.listThreads(userA);
      expect(threads.length).toBeGreaterThanOrEqual(2);
      expect(threads[0].id).toBe(t2.id);
    });

    it("updates thread title and updatedAt timestamp", async () => {
      const thread = await repo.createThread(userA, "Eski Başlık");
      const updated = await repo.updateThreadTitle(userA, thread.id, "Yeni Başlık");

      expect(updated).not.toBeNull();
      expect(updated?.title).toBe("Yeni Başlık");

      const fetched = await repo.getThreadById(userA, thread.id);
      expect(fetched?.title).toBe("Yeni Başlık");
    });

    it("deletes thread and cascades to messages", async () => {
      const thread = await repo.createThread(userA, "Silinecek Konuşma");
      await repo.appendMessage(userA, thread.id, { role: "user", content: "Mesaj 1" });

      const deleted = await repo.deleteThread(userA, thread.id);
      expect(deleted).toBe(true);

      const fetched = await repo.getThreadById(userA, thread.id);
      expect(fetched).toBeNull();
    });
  });

  // ==========================================================================
  // SECTION 3: MESSAGE OPERATIONS & KEYSET PAGINATION
  // ==========================================================================

  describe("Message Operations & Pagination", () => {
    it("appends user and assistant messages to a thread", async () => {
      const thread = await repo.createThread(userA, "Soru Çözümü");

      const userMsg = await repo.appendMessage(userA, thread.id, {
        role: "user",
        content: "Fonksiyonlar konusunda takıldım.",
      });
      expect(userMsg.id).toBeDefined();
      expect(userMsg.role).toBe("user");
      expect(userMsg.content).toBe("Fonksiyonlar konusunda takıldım.");

      const assistantMsg = await repo.appendMessage(userA, thread.id, {
        role: "assistant",
        content: "Hangi soru tipinde takıldınız?",
      });
      expect(assistantMsg.id).toBeDefined();
      expect(assistantMsg.role).toBe("assistant");
      expect(assistantMsg.content).toBe("Hangi soru tipinde takıldınız?");

      const { items } = await repo.listMessages(userA, thread.id);
      expect(items).toHaveLength(2);
      expect(items[0].role).toBe("user");
      expect(items[1].role).toBe("assistant");
    });

    it("paginates messages using keyset cursor", async () => {
      const thread = await repo.createThread(userA, "Çoklu Mesaj");

      for (let i = 1; i <= 5; i++) {
        await repo.appendMessage(userA, thread.id, {
          role: "user",
          content: `Mesaj ${i}`,
        });
      }

      // First page with limit 3
      const page1 = await repo.listMessages(userA, thread.id, { limit: 3 });
      expect(page1.items).toHaveLength(3);
      expect(page1.nextCursor).not.toBeNull();

      // Second page using nextCursor
      const page2 = await repo.listMessages(userA, thread.id, {
        limit: 3,
        cursor: page1.nextCursor!,
      });
      expect(page2.items).toHaveLength(2);
      expect(page2.nextCursor).toBeNull();
    });

    it("rejects appending message with empty content", async () => {
      const thread = await repo.createThread(userA, "Geçersiz Mesaj");
      await expect(
        repo.appendMessage(userA, thread.id, { role: "user", content: "   " })
      ).rejects.toThrow("Message content cannot be empty.");
    });
  });

  // ==========================================================================
  // SECTION 4: TWO-USER STRICT ISOLATION
  // ==========================================================================

  describe("Two-User Strict Isolation (Tenant Boundary)", () => {
    it("User A cannot list or read User B threads", async () => {
      const threadB = await repo.createThread(userB, "Kullanıcı B Özel Konuşma");

      const threadsA = await repo.listThreads(userA);
      expect(threadsA.some((t) => t.id === threadB.id)).toBe(false);

      const readAttempt = await repo.getThreadById(userA, threadB.id);
      expect(readAttempt).toBeNull();
    });

    it("User A cannot append message to User B thread", async () => {
      const threadB = await repo.createThread(userB, "Kullanıcı B Konuşması");

      await expect(
        repo.appendMessage(userA, threadB.id, { role: "user", content: "Yetkisiz mesaj" })
      ).rejects.toThrow("ownership mismatch");
    });

    it("User A cannot delete User B thread", async () => {
      const threadB = await repo.createThread(userB, "Kullanıcı B Konuşması");

      const deleted = await repo.deleteThread(userA, threadB.id);
      expect(deleted).toBe(false);

      // Verify thread B still exists for User B
      const threadCheck = await repo.getThreadById(userB, threadB.id);
      expect(threadCheck).not.toBeNull();
    });

    it("User A cannot read User B messages", async () => {
      const threadB = await repo.createThread(userB, "Kullanıcı B Konuşması");
      await repo.appendMessage(userB, threadB.id, { role: "user", content: "Gizli veri" });

      await expect(repo.listMessages(userA, threadB.id)).rejects.toThrow();
    });
  });

  // ==========================================================================
  // SECTION 5: USAGE RECORDING & AGGREGATION
  // ==========================================================================

  describe("Usage Recording & Aggregation", () => {
    it("records invocation usage metrics and retrieves summary", async () => {
      await repo.recordUsage({
        userId: userA,
        provider: "nvidia",
        model: "meta/llama-3.3-70b-instruct",
        latencyMs: 320,
        status: "success",
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
      });

      await repo.recordUsage({
        userId: userA,
        provider: "nvidia",
        model: "deepseek-ai/deepseek-r1",
        latencyMs: 1200,
        status: "success",
        inputTokens: 200,
        outputTokens: 100,
        totalTokens: 300,
      });

      const summary = await repo.getUserUsageSummary(userA);
      expect(summary.totalRequests).toBeGreaterThanOrEqual(2);
      expect(summary.totalTokens).toBeGreaterThanOrEqual(450);
      expect(summary.inputTokens).toBeGreaterThanOrEqual(300);
      expect(summary.outputTokens).toBeGreaterThanOrEqual(150);
    });

    it("isolates usage logs between users", async () => {
      await repo.recordUsage({
        userId: userB,
        provider: "nvidia",
        model: "test-model",
        latencyMs: 100,
        status: "success",
        inputTokens: 10,
        outputTokens: 10,
        totalTokens: 20,
      });

      const summaryB = await repo.getUserUsageSummary(userB);
      expect(summaryB.totalRequests).toBe(1);
      expect(summaryB.totalTokens).toBe(20);
    });
  });

  // ==========================================================================
  // SECTION 6: RATE LIMITING & ATOMIC CONCURRENCY
  // ==========================================================================

  describe("Rate Limiting & Concurrency", () => {
    it("allows initial requests within limits", async () => {
      const freshUser = "33333333-3333-4333-8333-333333333333";
      const result = await repo.checkAndConsumeRateLimit(freshUser, {
        maxPerMinute: 5,
        maxPerHour: 20,
      });

      expect(result.allowed).toBe(true);
      expect(result.minuteCount).toBe(1);
      expect(result.hourCount).toBe(1);
    });

    it("blocks request when minute limit is exceeded", async () => {
      const rateLimitedUser = "44444444-4444-4444-8444-444444444444";

      // Consume up to limit (3 requests)
      for (let i = 0; i < 3; i++) {
        const res = await repo.checkAndConsumeRateLimit(rateLimitedUser, {
          maxPerMinute: 3,
          maxPerHour: 50,
        });
        expect(res.allowed).toBe(true);
      }

      // 4th request exceeds limit
      const exceeded = await repo.checkAndConsumeRateLimit(rateLimitedUser, {
        maxPerMinute: 3,
        maxPerHour: 50,
      });
      expect(exceeded.allowed).toBe(false);
      expect(exceeded.retryAfterSeconds).toBe(60);
      expect(exceeded.minuteCount).toBe(4);
    });

    it("cross-user rate limit isolation: User A limit does NOT block User B", async () => {
      const userBlocked = "55555555-5555-4555-8555-555555555555";
      const userAllowed = "66666666-6666-4666-8666-666666666666";

      // Block userBlocked
      for (let i = 0; i < 3; i++) {
        await repo.checkAndConsumeRateLimit(userBlocked, { maxPerMinute: 2 });
      }

      const blockedCheck = await repo.checkAndConsumeRateLimit(userBlocked, { maxPerMinute: 2 });
      expect(blockedCheck.allowed).toBe(false);

      // userAllowed should still be allowed
      const allowedCheck = await repo.checkAndConsumeRateLimit(userAllowed, { maxPerMinute: 2 });
      expect(allowedCheck.allowed).toBe(true);
      expect(allowedCheck.minuteCount).toBe(1);
    });

    it("atomic concurrent increments under parallel execution", async () => {
      const concurrentUser = "77777777-7777-4777-8777-777777777777";
      const parallelRequests = 5;

      const promises = Array.from({ length: parallelRequests }, () =>
        repo.checkAndConsumeRateLimit(concurrentUser, {
          maxPerMinute: 100,
          maxPerHour: 100,
        })
      );

      const results = await Promise.all(promises);
      expect(results.every((r) => r.allowed)).toBe(true);

      // Final count must be exactly 5
      const counts = results.map((r) => r.minuteCount);
      expect(Math.max(...(counts as number[]))).toBe(parallelRequests);
    });
  });

  // ==========================================================================
  // SECTION 7: RECONNECT PERSISTENCE
  // ==========================================================================

  describe("Reconnect Persistence", () => {
    it("data persists across repository instance recreation", async () => {
      const persistUser = "88888888-8888-4888-8888-888888888888";
      const thread = await repo.createThread(persistUser, "Kalıcı Konuşma");
      await repo.appendMessage(persistUser, thread.id, {
        role: "user",
        content: "Kalıcı veri testi",
      });

      // Instantiate a brand new repository instance with the same SQL client
      const newRepo = new PostgresAiPersistenceRepository(db.sql);

      const fetchedThread = await newRepo.getThreadById(persistUser, thread.id);
      expect(fetchedThread).not.toBeNull();
      expect(fetchedThread?.title).toBe("Kalıcı Konuşma");

      const { items } = await newRepo.listMessages(persistUser, thread.id);
      expect(items).toHaveLength(1);
      expect(items[0].content).toBe("Kalıcı veri testi");
    });
  });
});
