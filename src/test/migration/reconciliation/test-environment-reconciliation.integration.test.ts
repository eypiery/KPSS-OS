/**
 * @fileoverview M33 Reconciliation Core Test-Environment Execution Test Suite (Wave 0 / W0-G4 Completion).
 *
 * Proves that the generic C4 reconciliation core executes against the isolated Supabase
 * TEST environment using real database rows, real Auth users, and database-level RLS isolation.
 *
 * Scenarios verified:
 * A. CLEAN: Seed known TEST rows -> Read real TEST rows -> Reconcile actual vs expected -> CLEAN.
 * B. MUTATED EXPECTATION: Alter expected shadow representation in memory -> Deterministic ROW_HASH_MISMATCH.
 * C. MISSING TARGET / SOURCE: Remove one expected row in memory -> Classifies missing row correctly.
 * D. RLS / USER SCOPE: User A's read never includes User B's row (preserves C3 isolation).
 * E. FAIL-CLOSED GATE: Fails closed when prerequisite environment is missing in gate mode.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { reconcile } from "@/lib/migration/reconciliation";
import {
  TestDbReconciliationAdapter,
  isTestEnvironmentConfigured,
  isM33GateModeActive,
  assertTestEnvironmentSafety,
  probeTestDbConnectivity,
  decideM33Environment,
} from "./test-db-adapter";

describe("M33 Reconciliation: Isolated Supabase TEST Environment Execution", () => {
  let adapter: TestDbReconciliationAdapter | null = null;
  let topicId: string;
  let userA: string | null = null;
  let userB: string | null = null;
  let testEnvReady = false;

  beforeAll(async () => {
    testEnvReady = false;
    const gate = isM33GateModeActive();
    const configured = isTestEnvironmentConfigured();

    // X3-R2 MEDIUM-1 — a BOUNDED connectivity preflight (resolves in <= ~8s, far
    // below the 20s Vitest hookTimeout) so an unreachable pooler becomes an
    // explicit skip / fail-closed BEFORE Vitest kills this hook.
    const probe = configured
      ? await probeTestDbConnectivity()
      : { reachable: false, reason: "not configured" };

    const decision = decideM33Environment({
      configured,
      reachable: probe.reachable,
      reachableReason: probe.reason,
      gate,
    });

    if (decision.action === "fail") {
      throw new Error(`[FAIL-CLOSED] M33 TEST gate: ${decision.reason}`);
    }
    if (decision.action === "skip") {
      console.warn(`[skip] M33 TEST reconciliation suite — ${decision.reason}. BLOCKED_EXTERNAL (local, non-gate).`);
      return;
    }

    // decision.action === "run" — the isolated TEST DB answered `select 1`.
    try {
      adapter = new TestDbReconciliationAdapter();
      topicId = await adapter.fetchAnyTopicId();
      userA = await adapter.createTestAuthUser();
      userB = await adapter.createTestAuthUser();
      testEnvReady = true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (gate) {
        throw new Error(`[FAIL-CLOSED] M33 TEST setup failed after a reachable probe: ${msg}`);
      }
      console.warn(`[skip] M33 TEST DB init failed after a reachable probe: ${msg}. BLOCKED_EXTERNAL.`);
      testEnvReady = false;
    }
  });

  afterAll(async () => {
    if (adapter) {
      if (userA) {
        await adapter.cleanupWorkbookCards(userA).catch(() => {});
        await adapter.deleteTestAuthUser(userA).catch(() => {});
      }
      if (userB) {
        await adapter.cleanupWorkbookCards(userB).catch(() => {});
        await adapter.deleteTestAuthUser(userB).catch(() => {});
      }
      await adapter.close().catch(() => {});
    }
  });

  afterEach(async () => {
    if (adapter && userA) {
      await adapter.cleanupWorkbookCards(userA).catch(() => {});
    }
    if (adapter && userB) {
      await adapter.cleanupWorkbookCards(userB).catch(() => {});
    }
  });

  it("Scenario A (CLEAN): reads real TEST rows and reconciles cleanly against expected shadow representation", async (ctx) => {
    if (!testEnvReady || !adapter || !userA) {
      ctx.skip(); // explicit skip — BLOCKED_EXTERNAL (see beforeAll warn)
      return;
    }

    const cardId1 = randomUUID();
    const cardId2 = randomUUID();
    const fixedTime = "2026-09-02T12:00:00.000Z";

    // 1. Seed real rows into isolated TEST database
    await adapter.seedWorkbookCards(
      userA,
      topicId,
      [
        {
          id: cardId1,
          questionFace: "Temel Kavramlar: Çift sayılar toplamı kuralı nedir?",
          answerFace: "İki çift sayının toplamı her zaman çifttir.",
        },
        {
          id: cardId2,
          questionFace: "Temel Kavramlar: Tek sayı ile çift sayının çarpımı nedir?",
          answerFace: "Tek ile çift sayının çarpımı daima çifttir.",
        },
      ],
      fixedTime,
    );

    // 2. Read real rows from TEST database via the adapter
    const realDbRows = await adapter.fetchWorkbookCards(userA);
    expect(realDbRows).toHaveLength(2);

    // 3. Construct expected synthetic / shadow representation
    const expectedShadowRows = [
      {
        id: cardId1,
        userId: userA,
        topicId,
        questionFace: "Temel Kavramlar: Çift sayılar toplamı kuralı nedir?",
        answerFace: "İki çift sayının toplamı her zaman çifttir.",
        createdAt: fixedTime,
        updatedAt: fixedTime,
      },
      {
        id: cardId2,
        userId: userA,
        topicId,
        questionFace: "Temel Kavramlar: Tek sayı ile çift sayının çarpımı nedir?",
        answerFace: "Tek ile çift sayının çarpımı daima çifttir.",
        createdAt: fixedTime,
        updatedAt: fixedTime,
      },
    ];

    // 4. Execute C4 reconciliation
    const report = reconcile({
      scope: "workbook_cards",
      source: realDbRows,
      target: expectedShadowRows,
      compare: { identity: "id" },
    });

    // 5. Assert CLEAN status and zero discrepancies
    expect(report.status).toBe("CLEAN");
    expect(report.counts.sourceRows).toBe(2);
    expect(report.counts.targetRows).toBe(2);
    expect(report.counts.matchedRows).toBe(2);
    expect(report.counts.mismatchedRows).toBe(0);
    expect(report.checksums.match).toBe(true);
    expect(report.mismatches).toHaveLength(0);
  });

  it("Scenario B (MUTATED EXPECTATION): detects in-memory altered shadow representation as ROW_HASH_MISMATCH", async (ctx) => {
    if (!testEnvReady || !adapter || !userA) {
      ctx.skip();
      return;
    }

    const cardId1 = randomUUID();
    const fixedTime = "2026-09-02T12:00:00.000Z";

    await adapter.seedWorkbookCards(
      userA,
      topicId,
      [
        {
          id: cardId1,
          questionFace: "Tarih: Kadeş Antlaşması tarihi nedir?",
          answerFace: "M.Ö. 1280",
        },
      ],
      fixedTime,
    );

    const realDbRows = await adapter.fetchWorkbookCards(userA);
    expect(realDbRows).toHaveLength(1);

    // Mutate the expected shadow representation in memory (divergent answerFace)
    const mutatedExpectedRows = [
      {
        id: cardId1,
        userId: userA,
        topicId,
        questionFace: "Tarih: Kadeş Antlaşması tarihi nedir?",
        answerFace: "M.Ö. 1296 (MUTATED_EXPECTATION_VALUE)",
        createdAt: fixedTime,
        updatedAt: fixedTime,
      },
    ];

    const report = reconcile({
      scope: "workbook_cards",
      source: realDbRows,
      target: mutatedExpectedRows,
      compare: { identity: "id" },
    });

    expect(report.status).toBe("MISMATCH");
    expect(report.counts.matchedRows).toBe(0);
    expect(report.counts.mismatchedRows).toBe(1);
    expect(report.checksums.match).toBe(false);

    // Mismatch must identify ROW_HASH_MISMATCH on answerFace
    const hashMismatch = report.mismatches.find((m) => m.kind === "ROW_HASH_MISMATCH");
    expect(hashMismatch).toBeDefined();
    expect(hashMismatch?.key).toContain(cardId1);
    expect(hashMismatch?.differingFields).toContain("answerFace");
  });

  it("Scenario C (MISSING TARGET / SOURCE): correctly identifies missing rows between TEST DB and shadow set", async (ctx) => {
    if (!testEnvReady || !adapter || !userA) {
      ctx.skip();
      return;
    }

    const cardId1 = randomUUID();
    const cardId2 = randomUUID();
    const fixedTime = "2026-09-02T12:00:00.000Z";

    await adapter.seedWorkbookCards(
      userA,
      topicId,
      [
        { id: cardId1, questionFace: "Coğrafya: Türkiye'nin en yüksek dağı?", answerFace: "Ağrı Dağı" },
        { id: cardId2, questionFace: "Coğrafya: Türkiye'nin en büyük gölü?", answerFace: "Van Gölü" },
      ],
      fixedTime,
    );

    const realDbRows = await adapter.fetchWorkbookCards(userA);
    expect(realDbRows).toHaveLength(2);

    // Expected set is missing cardId2
    const incompleteExpectedRows = [
      {
        id: cardId1,
        userId: userA,
        topicId,
        questionFace: "Coğrafya: Türkiye'nin en yüksek dağı?",
        answerFace: "Ağrı Dağı",
        createdAt: fixedTime,
        updatedAt: fixedTime,
      },
    ];

    const report = reconcile({
      scope: "workbook_cards",
      source: realDbRows,
      target: incompleteExpectedRows,
      compare: { identity: "id" },
    });

    expect(report.status).toBe("MISMATCH");
    expect(report.counts.sourceRows).toBe(2);
    expect(report.counts.targetRows).toBe(1);

    const missingTarget = report.mismatches.find((m) => m.kind === "ROW_MISSING_TARGET");
    expect(missingTarget).toBeDefined();
    expect(missingTarget?.key).toContain(cardId2);
  });

  it("Scenario D (RLS / USER SCOPE): proves User A's bounded read never leaks User B's rows (C3 isolation)", async (ctx) => {
    if (!testEnvReady || !adapter || !userA || !userB) {
      ctx.skip();
      return;
    }

    const cardA1 = randomUUID();
    const cardB1 = randomUUID();
    const fixedTime = "2026-09-02T12:00:00.000Z";

    // Seed rows for User A and User B
    await adapter.seedWorkbookCards(
      userA,
      topicId,
      [{ id: cardA1, questionFace: "User A Question", answerFace: "User A Answer" }],
      fixedTime,
    );
    await adapter.seedWorkbookCards(
      userB,
      topicId,
      [{ id: cardB1, questionFace: "User B Private Question", answerFace: "User B Private Answer" }],
      fixedTime,
    );

    // 1. User A executes authenticated RLS read
    const userARlsRows = await adapter.fetchWorkbookCardsViaRls(userA);
    expect(userARlsRows.some((r) => r.id === cardA1)).toBe(true);
    expect(userARlsRows.some((r) => r.id === cardB1)).toBe(false); // CRITICAL: User B row absent

    // 2. User B executes authenticated RLS read
    const userBRlsRows = await adapter.fetchWorkbookCardsViaRls(userB);
    expect(userBRlsRows.some((r) => r.id === cardB1)).toBe(true);
    expect(userBRlsRows.some((r) => r.id === cardA1)).toBe(false); // CRITICAL: User A row absent

    // 3. User A's RLS rows reconcile cleanly with User A's expectation
    const reportUserA = reconcile({
      scope: "workbook_cards",
      source: userARlsRows,
      target: [
        {
          id: cardA1,
          userId: userA,
          topicId,
          questionFace: "User A Question",
          answerFace: "User A Answer",
          createdAt: fixedTime,
          updatedAt: fixedTime,
        },
      ],
      compare: { identity: "id" },
    });
    expect(reportUserA.status).toBe("CLEAN");
    expect(reportUserA.counts.matchedRows).toBe(1);
    expect(reportUserA.counts.mismatchedRows).toBe(0);
  });

  it("Scenario E (FAIL-CLOSED GUARD): assertTestEnvironmentSafety rejects production or unconfigured env", () => {
    // 1. Missing KPSS_TEST_ENV fails closed
    expect(() => {
      const orig = process.env.KPSS_TEST_ENV;
      try {
        delete process.env.KPSS_TEST_ENV;
        assertTestEnvironmentSafety("test-guard");
      } finally {
        if (orig) process.env.KPSS_TEST_ENV = orig;
      }
    }).toThrow(/KPSS_TEST_ENV=true marker is required/);

    // 2. Production project ref fails closed
    expect(() => {
      const orig = process.env.TEST_SUPABASE_URL;
      try {
        process.env.TEST_SUPABASE_URL = "https://kqovzwfxnwrjhzqddpoc.supabase.co";
        assertTestEnvironmentSafety("test-guard");
      } finally {
        if (orig) process.env.TEST_SUPABASE_URL = orig;
      }
    }).toThrow(/points to PRODUCTION project/);
  });
});
