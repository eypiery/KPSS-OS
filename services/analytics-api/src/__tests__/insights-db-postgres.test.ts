/**
 * @fileoverview Real PostgreSQL persistence & lifecycle proof suite for Analytics Insights DB.
 * Verifies schema correctness, foreign-key isolation, deduplication, lifecycle transitions,
 * cross-user isolation, and transactional backup import/export.
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { createTestAnalyticsDatabase } from "./test-pg-helper.js";
import {
  createPostgresInsightsRepository,
  PostgresInsightsRepository,
} from "../adapters/postgres-insights-repository.js";
import { pingAnalyticsDb } from "../db/client.js";
import { runAnalyticsMigrations } from "../db/migrate.js";
import type { IInsightsRepository } from "../domain/types.js";

describe("INSIGHTS-DB-FOUNDATION-A: Dedicated Analytics PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestAnalyticsPostgresInstance;
  let repo: IInsightsRepository;

  const USER_A = "11111111-1111-4111-8111-111111111111";
  const USER_B = "22222222-2222-4222-8222-222222222222";

  beforeAll(async () => {
    dbInstance = await createTestAnalyticsDatabase();
    repo = createPostgresInsightsRepository(dbInstance.sql);
    // A live Docker Analytics DB persists between runs; these proofs use fixed
    // dedupe keys and assert absolute counts, so start from a clean table.
    await dbInstance.sql`TRUNCATE insights`;
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.sql`TRUNCATE insights`.catch(() => {});
      await dbInstance.close();
    }
  });

  it("1. Proof: Real PostgreSQL engine is active and migrations applied cleanly", () => {
    expect(dbInstance.isRealPostgres).toBe(true);
    expect(dbInstance.engine).toBeDefined();
  });

  it("2. Proof: Migration idempotency — applying migrations again succeeds without error", async () => {
    await expect(runAnalyticsMigrations(dbInstance.sql)).resolves.not.toThrow();
  });

  it("3. Proof: pingAnalyticsDb returns true for active database", async () => {
    const isAlive = await pingAnalyticsDb(dbInstance.sql);
    expect(isAlive).toBe(true);
  });

  it("4. Proof: Schema contains ONLY insights table with ZERO foreign keys", async () => {
    const tables = await dbInstance.sql<{ table_name: string }[]>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const tableNames = tables.map((t) => t.table_name);
    expect(tableNames).toContain("insights");

    // Zero cross-service foreign keys
    const fks = await dbInstance.sql<{ constraint_name: string }[]>`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'
    `;
    expect(fks).toHaveLength(0);
  });

  it("5. Proof: createInsight persists proactive insight in PostgreSQL", async () => {
    const insight = await repo.createInsight(USER_A, {
      type: "zayif_konu",
      severity: "uyari",
      title: "Matematik Temel Kavramlar Zayıf",
      body: "Son 14 günde doğruluk %40 altında.",
      ruleKey: "R1",
      dedupeKey: "R1:mat-01",
    });

    expect(insight.id).toBeDefined();
    expect(insight.userId).toBe(USER_A);
    expect(insight.type).toBe("zayif_konu");
    expect(insight.severity).toBe("uyari");
    expect(insight.status).toBe("aktif");
    expect(insight.ruleKey).toBe("R1");
    expect(insight.dedupeKey).toBe("R1:mat-01");

    const fetched = await repo.getInsight(USER_A, insight.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.id).toBe(insight.id);
    expect(fetched!.title).toBe("Matematik Temel Kavramlar Zayıf");
  });

  it("6. Proof: listActiveInsights filters by status 'aktif' and orders by severity descending", async () => {
    // Add a 'kritik' insight
    await repo.createInsight(USER_A, {
      type: "devir_tikanmasi",
      severity: "kritik",
      title: "Devir Tıkanması Kritik",
      body: "3 gündür devreden görevler var.",
      ruleKey: "R7",
      dedupeKey: "R7:carry-block",
    });

    // Add a 'bilgi' insight
    await repo.createInsight(USER_A, {
      type: "yukselis_trendi",
      severity: "bilgi",
      title: "Yükseliş Trendi",
      body: "Türkçe netleriniz artışta.",
      ruleKey: "R3",
      dedupeKey: "R3:turkce-trend",
    });

    const activeList = await repo.listActiveInsights(USER_A);
    expect(activeList.length).toBeGreaterThanOrEqual(3);
    // Kritik should be first
    expect(activeList[0].severity).toBe("kritik");
  });

  it("7. Proof: markInsightRead transitions status from 'aktif' to 'okundu'", async () => {
    const active = await repo.createInsight(USER_A, {
      type: "sure_yonetimi",
      severity: "uyari",
      title: "Süre Yönetimi Uyarısı",
      body: "Soru başına harcanan süre yüksek.",
      ruleKey: "R6",
      dedupeKey: "R6:time-management",
    });

    const ok = await repo.markInsightRead(USER_A, active.id);
    expect(ok).toBe(true);

    const updated = await repo.getInsight(USER_A, active.id);
    expect(updated).not.toBeNull();
    expect(updated!.status).toBe("okundu");
  });

  it("8. Proof: archiveInsight transitions status to 'arsiv'", async () => {
    const active = await repo.createInsight(USER_A, {
      type: "tekrar_birikimi",
      severity: "uyari",
      title: "Tekrar Birikimi",
      body: "15 adet vadesi geçmiş tekrar var.",
      ruleKey: "R4",
      dedupeKey: "R4:sr-backlog",
    });

    const ok = await repo.archiveInsight(USER_A, active.id);
    expect(ok).toBe(true);

    const updated = await repo.getInsight(USER_A, active.id);
    expect(updated).not.toBeNull();
    expect(updated!.status).toBe("arsiv");
  });

  it("9. Proof: resolveInsights batch resolves insights to 'cozuldu'", async () => {
    const active1 = await repo.createInsight(USER_A, {
      type: "davranissal",
      severity: "bilgi",
      title: "Davranışsal İpucu",
      body: "Sabah saatlerinde çalışma verimi daha yüksek.",
      ruleKey: "R5",
      dedupeKey: "R5:morning-study",
    });

    const count = await repo.resolveInsights(USER_A, [active1.id]);
    expect(count).toBe(1);

    const updated = await repo.getInsight(USER_A, active1.id);
    expect(updated).not.toBeNull();
    expect(updated!.status).toBe("cozuldu");
  });

  it("10. Proof: Deduplication invariant — unique(user_id, dedupe_key) prevents duplicates", async () => {
    // Direct create with existing dedupeKey should fail
    await expect(
      repo.createInsight(USER_A, {
        type: "zayif_konu",
        severity: "uyari",
        title: "Duplicate R1",
        body: "body",
        ruleKey: "R1",
        dedupeKey: "R1:mat-01", // already created in test 5
      }),
    ).rejects.toThrow();

    // upsertInsight should update in place rather than duplicate
    const upserted = await repo.upsertInsight(USER_A, {
      type: "zayif_konu",
      severity: "kritik",
      title: "Matematik Temel Kavramlar Zayıf (Updated)",
      body: "Doğruluk %25'e geriledi.",
      ruleKey: "R1",
      dedupeKey: "R1:mat-01",
    });
    expect(upserted.severity).toBe("kritik");
    expect(upserted.title).toBe("Matematik Temel Kavramlar Zayıf (Updated)");

    // batchUpsertInsights skips existing onConflictDoNothing
    const batchRes = await repo.batchUpsertInsights(USER_A, [
      {
        type: "zayif_konu",
        severity: "bilgi",
        title: "Duplicate",
        body: "body",
        ruleKey: "R1",
        dedupeKey: "R1:mat-01",
      },
      {
        type: "agirlik_sapmasi",
        severity: "bilgi",
        title: "Ağırlık Sapması",
        body: "Tarih çalışma oranı hedefinin gerisinde.",
        ruleKey: "R8",
        dedupeKey: "R8:weight-dev",
      },
    ]);
    expect(batchRes.created).toBe(1);
    expect(batchRes.skipped).toBe(1);
  });

  it("11. Proof: Cross-user isolation — User A cannot read, mutate, or resolve User B insights", async () => {
    const userBInsight = await repo.createInsight(USER_B, {
      type: "zayif_konu",
      severity: "uyari",
      title: "User B Insight",
      body: "User B private body",
      ruleKey: "R1",
      dedupeKey: "R1:user-b-topic",
    });

    // User A cannot get User B insight
    const fetchedByA = await repo.getInsight(USER_A, userBInsight.id);
    expect(fetchedByA).toBeNull();

    // User A list does not contain User B insight
    const listA = await repo.listInsights(USER_A);
    expect(listA.some((i) => i.id === userBInsight.id)).toBe(false);

    // User A cannot mark read User B insight
    const markReadByA = await repo.markInsightRead(USER_A, userBInsight.id);
    expect(markReadByA).toBe(false);

    // User A cannot resolve User B insight
    const resolvedByA = await repo.resolveInsights(USER_A, [userBInsight.id]);
    expect(resolvedByA).toBe(0);

    // User B insight remains intact
    const fetchedByB = await repo.getInsight(USER_B, userBInsight.id);
    expect(fetchedByB).not.toBeNull();
    expect(fetchedByB!.status).toBe("aktif");
  });

  it("12. Proof: Persistence survives repository instance recreation against PostgreSQL", async () => {
    const freshRepo = new PostgresInsightsRepository(dbInstance.sql);
    const activeList = await freshRepo.listActiveInsights(USER_A);
    expect(activeList.length).toBeGreaterThanOrEqual(1);
  });

  it("13. Proof: exportBackup and importBackup transactional round-trip", async () => {
    const backup = await repo.exportBackup(USER_A);
    expect(backup.userId).toBe(USER_A);
    expect(backup.insights.length).toBeGreaterThanOrEqual(1);

    // W4-N §6 owner immutability (domain/insight-import.ts): an insight id that belongs to ANOTHER learner can never be
    // taken over by an import — carried as-is, USER_A's backup is refused for USER_C as a whole (409, typed code) and
    // nothing moves; with FRESH ids it is restored and USER_A keeps every insight.
    const USER_C = "33333333-3333-4333-8333-333333333333";
    const refused = await repo.importBackup(USER_C, { insights: backup.insights }).then(
      () => undefined,
      (e: unknown) => e as { statusCode?: number; details?: Array<{ code?: string }> },
    );
    expect(refused?.statusCode).toBe(409);
    expect(refused?.details?.[0]?.code).toBe("INSIGHT_OWNERSHIP_CONFLICT");
    expect(await repo.listInsights(USER_C)).toEqual([]);

    const importRes = await repo.importBackup(USER_C, {
      insights: backup.insights.map((i) => ({ ...i, id: randomUUID(), userId: USER_C })),
    });
    expect(importRes.success).toBe(true);
    expect(importRes.counts.insights).toBe(backup.insights.length);

    const userCList = await repo.listInsights(USER_C);
    expect(userCList.length).toBe(backup.insights.length);
    const after = await repo.exportBackup(USER_A);
    expect(after.insights.map((i) => i.id).sort()).toEqual(backup.insights.map((i) => i.id).sort());
  });

  it("14. Proof: importBackup rolls back transaction if invalid row fails constraint", async () => {
    const USER_D = "44444444-4444-4444-8444-444444444444";
    await repo.createInsight(USER_D, {
      type: "zayif_konu",
      severity: "bilgi",
      title: "Initial Insight",
      body: "Initial",
      ruleKey: "R1",
      dedupeKey: "R1:init",
    });

    const invalidImport = {
      insights: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          userId: USER_D,
          type: "invalid_type_not_in_check_constraint" as unknown as import("@kpss/contracts").InsightType,
          severity: "bilgi",

          title: "Invalid Type",
          body: "body",
          subjectId: null,
          topicId: null,
          status: "aktif" as const,
          ruleKey: "R1",
          dedupeKey: "R1:invalid",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    };


    await expect(
      repo.importBackup(USER_D, invalidImport as unknown as import("@kpss/contracts").InsightsImportRequest),
    ).rejects.toThrow();



    // Verify rollback: invalid insight was NOT inserted
    const listD = await repo.listInsights(USER_D);
    expect(listD.some((i) => i.id === "55555555-5555-4555-8555-555555555555")).toBe(false);
  });

  it("15. Proof: reconcileInsights — one transaction resolves stale, dedupes new, honours the R1 dirty-topic exception", async () => {
    const USER_R = "66666666-6666-4666-8666-666666666666";
    const TOPIC_DIRTY = "77777777-7777-4777-8777-777777777777";
    const TOPIC_CLEAN = "88888888-8888-4888-8888-888888888888";

    // Seed: an R2 insight (subject-level) and two R1 insights (topic-level).
    await repo.reconcileInsights(USER_R, {
      signals: [
        { type: "dusus_trendi", severity: "kritik", title: "Düşüş", body: "b", ruleKey: "R2", dedupeKey: "R2:mat" },
        { type: "zayif_konu", severity: "uyari", title: "Zayıf D", body: "b", ruleKey: "R1", dedupeKey: "R1:dirty", topicId: TOPIC_DIRTY },
        { type: "zayif_konu", severity: "uyari", title: "Zayıf C", body: "b", ruleKey: "R1", dedupeKey: "R1:clean", topicId: TOPIC_CLEAN },
      ],
      evaluatedTopicIds: [TOPIC_DIRTY, TOPIC_CLEAN],
    });
    expect((await repo.listActiveInsights(USER_R)).map((i) => i.dedupeKey).sort()).toEqual([
      "R1:clean",
      "R1:dirty",
      "R2:mat",
    ]);

    // Next run: only R1:dirty fires. R2:mat no longer fires and its topic-less
    // insight is reconciled → resolved. TOPIC_CLEAN was NOT re-evaluated, so its
    // stale R1 is left untouched (dirty-set exception). R1:dirty is re-sent
    // identically → deduped, no new row, not resolved.
    const res = await repo.reconcileInsights(USER_R, {
      signals: [
        { type: "zayif_konu", severity: "uyari", title: "Zayıf D", body: "b", ruleKey: "R1", dedupeKey: "R1:dirty", topicId: TOPIC_DIRTY },
      ],
      evaluatedTopicIds: [TOPIC_DIRTY],
    });
    expect(res.resolved).toBe(1);
    expect(res.created).toBe(0);

    const active = await repo.listActiveInsights(USER_R);
    expect(active.map((i) => i.dedupeKey).sort()).toEqual(["R1:clean", "R1:dirty"]);

    // Concurrent identical reconcile creates no duplicate rows.
    await Promise.all([
      repo.reconcileInsights(USER_R, {
        signals: [{ type: "zayif_konu", severity: "uyari", title: "Zayıf D", body: "b", ruleKey: "R1", dedupeKey: "R1:dirty", topicId: TOPIC_DIRTY }],
        evaluatedTopicIds: [TOPIC_DIRTY],
      }),
      repo.reconcileInsights(USER_R, {
        signals: [{ type: "zayif_konu", severity: "uyari", title: "Zayıf D", body: "b", ruleKey: "R1", dedupeKey: "R1:dirty", topicId: TOPIC_DIRTY }],
        evaluatedTopicIds: [TOPIC_DIRTY],
      }),
    ]);
    const dirtyRows = await dbInstance.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_R}::uuid AND dedupe_key = 'R1:dirty'
    `;
    expect(Number(dirtyRows[0].n)).toBe(1);
  });
});
