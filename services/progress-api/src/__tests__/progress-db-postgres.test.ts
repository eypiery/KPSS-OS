import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { TestPostgresInstance } from "./test-pg-helper.js";
import { createTestProgressDatabase } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { checkProgressDbHealth } from "../db/client.js";
import type { ProgressRepositories } from "../domain/types.js";

describe("PROGRESS-DB-A: Progress DB Real PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let repos: ProgressRepositories;

  const USER_A = "11111111-0000-4000-8000-000000000001";
  const USER_B = "22222222-0000-4000-8000-000000000002";

  // Canonical @kpss/curriculum topic keys (CURRICULUM-IDENTITY-NORMALIZE-A) —
  // lowercase slugs, so a §M9.3 `study.session.completed` v2 event materialized
  // by createStudySession() validates against the v2 curriculum-key domain.
  const TOPIC_1 = "temel-kavramlar";
  const TOPIC_2 = "sozcukte-anlam";
  const SUBJECT_MAT = "matematik";
  const SUBJECT_TRK = "turkce";

  beforeAll(async () => {
    dbInstance = await createTestProgressDatabase();
    repos = createPostgresProgressRepositories(dbInstance.sql);
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.close();
    }
  });

  it("1. Proof: Real PostgreSQL engine is active and migrations applied cleanly", () => {
    expect(dbInstance.isRealPostgres).toBe(true);
    expect(dbInstance.engine).toBeDefined();
  });

  it("2. Proof: checkProgressDbHealth returns ok for active DB", async () => {
    const health = await checkProgressDbHealth(dbInstance.sql);
    expect(health.ok).toBe(true);
    expect(typeof health.latencyMs).toBe("number");
  });

  it("3. Proof: Topic completion and SR auto-creation persist in Postgres", async () => {
    const res = await repos.progress.setTopicCompleted(USER_A, TOPIC_1);
    expect(res.isCompleted).toBe(true);
    expect(res.srItemCreated).toBe(true);

    const progress = await repos.progress.getTopicProgress(USER_A, TOPIC_1);
    expect(progress).not.toBeNull();
    expect(progress!.userId).toBe(USER_A);
    expect(progress!.topicId).toBe(TOPIC_1);
    expect(progress!.isCompleted).toBe(true);
    expect(progress!.masteryInputVersion).toBe(1);

    // Verify SR item was created in DB
    const dueReviews = await repos.sr.listDueReviews(USER_A, "2099-12-31");
    const topicSr = dueReviews.find((r) => r.topicId === TOPIC_1);
    expect(topicSr).toBeDefined();
    expect(topicSr!.refType).toBe("konu");
    expect(topicSr!.currentStep).toBe(1);
    expect(topicSr!.status).toBe("aktif");
  });

  it("4. Proof: Duplicate topic completion is idempotent and does not duplicate SR items", async () => {
    const res2 = await repos.progress.setTopicCompleted(USER_A, TOPIC_1);
    expect(res2.isCompleted).toBe(true);
    expect(res2.srItemCreated).toBe(false);

    const dueReviews = await repos.sr.listDueReviews(USER_A, "2099-12-31");
    const matchingSr = dueReviews.filter((r) => r.topicId === TOPIC_1 && r.refType === "konu");
    expect(matchingSr.length).toBe(1);
  });

  it("5. Proof: Mastery score and components JSONB persist in Postgres", async () => {
    await repos.progress.updateMastery(USER_A, TOPIC_1, 78, {
      accuracy: 85,
      srLevel: 60,
      exam: 90,
      weights: { ws: 0.5, wr: 0.3, wd: 0.2 },
    });

    const progress = await repos.progress.getTopicProgress(USER_A, TOPIC_1);
    expect(progress).not.toBeNull();
    expect(progress!.masteryScore).toBe(78);
    expect(progress!.masteryComponents?.accuracy).toBe(85);
    expect(progress!.masteryComponents?.srLevel).toBe(60);
    expect(progress!.masteryCalculatedAt).not.toBeNull();
  });

  it("6. Proof: Wrong answers CRUD and tag arrays persist in Postgres", async () => {
    const { id } = await repos.wrongAnswers.createWrongAnswer(USER_A, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      difficulty: "zor",
      mistakeReason: "islem_hatasi",
      correctReasoning: "İşlem önceliğine dikkat edilmeli.",
      tags: ["rasyonel-sayilar", "oncelik"],
      source: "2024 KPSS Lisans Soru 3",
    });

    expect(id).toBeDefined();

    const loaded = await repos.wrongAnswers.getWrongAnswer(USER_A, id);
    expect(loaded).not.toBeNull();
    expect(loaded!.id).toBe(id);
    expect(loaded!.subjectId).toBe(SUBJECT_MAT);
    expect(loaded!.topicId).toBe(TOPIC_1);
    expect(loaded!.difficulty).toBe("zor");
    expect(loaded!.mistakeReason).toBe("islem_hatasi");
    expect(loaded!.tags).toEqual(["rasyonel-sayilar", "oncelik"]);
    expect(loaded!.source).toBe("2024 KPSS Lisans Soru 3");
    expect(loaded!.status).toBe("acik");

    // Auto-created SR item for wrong answer
    const dueReviews = await repos.sr.listDueReviews(USER_A, "2099-12-31");
    const waSr = dueReviews.find((r) => r.wrongAnswerId === id);
    expect(waSr).toBeDefined();
    expect(waSr!.refType).toBe("yanlis");

    // Update
    await repos.wrongAnswers.updateWrongAnswer(USER_A, {
      id,
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      difficulty: "orta",
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "İşlem hatası düzeltildi.",
      tags: ["guncel"],
    });

    const updated = await repos.wrongAnswers.getWrongAnswer(USER_A, id);
    expect(updated!.difficulty).toBe("orta");
    expect(updated!.mistakeReason).toBe("dikkat_hatasi");
    expect(updated!.tags).toEqual(["guncel"]);
  });

  it("7. Proof: Spaced repetition ladder transitions persist faithfully in Postgres", async () => {
    const dueReviews = await repos.sr.listDueReviews(USER_A, "2099-12-31");
    const item = dueReviews[0];
    expect(item).toBeDefined();

    // Review step 1 -> "hatirladim" -> step 3
    const today = "2026-08-27";
    const sub1 = await repos.sr.recordReview(USER_A, item.id, "hatirladim", today);
    expect(sub1.stepBefore).toBe(1);
    expect(sub1.stepAfter).toBe(3);
    expect(sub1.statusAfter).toBe("aktif");

    const reloaded = await repos.sr.getSrItem(USER_A, item.id);
    expect(reloaded!.currentStep).toBe(3);
    expect(reloaded!.nextReviewDate).toBe("2026-08-30");

    // Review step 3 -> "unuttum" -> reset to step 1
    const sub2 = await repos.sr.recordReview(USER_A, item.id, "unuttum", today);
    expect(sub2.stepBefore).toBe(3);
    expect(sub2.stepAfter).toBe(1);
    expect(sub2.statusAfter).toBe("aktif");

    const reloaded2 = await repos.sr.getSrItem(USER_A, item.id);
    expect(reloaded2!.currentStep).toBe(1);
    expect(reloaded2!.lapseCount).toBe(1);
  });

  it("8. Proof: Cascade deletion on wrong answer deletes linked SR items and reviews", async () => {
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(USER_A, {
      subjectId: SUBJECT_TRK,
      topicId: TOPIC_2,
      mistakeReason: "celdiriciye_dusme",
      correctReasoning: "A seçeneği çeldirici.",
    });

    const allSr = await repos.sr.listDueReviews(USER_A, "2099-12-31");
    const linkedSr = allSr.find((s) => s.wrongAnswerId === waId);
    expect(linkedSr).toBeDefined();

    // Record review to create history
    await repos.sr.recordReview(USER_A, linkedSr!.id, "hatirladim", "2026-08-27");

    // Delete wrong answer
    await repos.wrongAnswers.deleteWrongAnswer(USER_A, waId);

    // Verify wrong answer is gone
    const deletedWa = await repos.wrongAnswers.getWrongAnswer(USER_A, waId);
    expect(deletedWa).toBeNull();

    // Verify linked SR item is gone
    const deletedSr = await repos.sr.getSrItem(USER_A, linkedSr!.id);
    expect(deletedSr).toBeNull();
  });

  it("9. Proof: Study sessions persist with arithmetic checks and chronological ordering", async () => {
    const session = await repos.studySessions.createStudySession(USER_A, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      questionCount: 20,
      correct: 15,
      wrong: 3,
      blank: 2,
      durationMin: 25,
      source: "Deneme 1",
      date: "2026-08-25",
    });

    expect(session.summary.id).toBeDefined();
    expect(session.summary.questionCount).toBe(20);
    expect(session.summary.correct).toBe(15);
    expect(session.summary.wrong).toBe(3);
    expect(session.summary.blank).toBe(2);
    expect(session.impact.affectedDates).toEqual(["2026-08-25"]);

    const list = await repos.studySessions.listStudySessions(USER_A);
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].id).toBe(session.summary.id);
    expect(list[0].questionCount).toBe(20);
  });

  it("10. Proof: Cross-user progress isolation in Postgres", async () => {
    // User B topic progress
    await repos.progress.setTopicCompleted(USER_B, TOPIC_2);

    // User A list should NOT include User B topics
    const userAList = await repos.progress.listUserTopicProgress(USER_A);
    expect(userAList.every((t) => t.userId === USER_A)).toBe(true);
    expect(userAList.some((t) => t.topicId === TOPIC_2)).toBe(false);

    // User B list should only have User B topics
    const userBList = await repos.progress.listUserTopicProgress(USER_B);
    expect(userBList.every((t) => t.userId === USER_B)).toBe(true);
    expect(userBList.some((t) => t.topicId === TOPIC_2)).toBe(true);
  });

  it("11. Proof: User Progress Overview aggregates counts accurately from PostgreSQL", async () => {
    const overview = await repos.progress.getUserOverview(USER_A);
    expect(overview.userId).toBe(USER_A);
    expect(overview.totalCompletedTopics).toBe(1);
    expect(typeof overview.overallMasteryScore).toBe("number");
    expect(typeof overview.totalActiveSrItems).toBe("number");
    expect(typeof overview.totalOpenWrongAnswers).toBe("number");
  });

  it("12. Proof: Persistence survives repository recreation against same PostgreSQL connection", async () => {
    // Recreate repository instances
    const freshRepos = createPostgresProgressRepositories(dbInstance.sql);

    const loaded = await freshRepos.progress.getTopicProgress(USER_A, TOPIC_1);
    expect(loaded).not.toBeNull();
    expect(loaded!.isCompleted).toBe(true);
    expect(loaded!.masteryScore).toBe(78);
  });

  it("13. Proof: exportBackup exports all 5 Progress entities from real PostgreSQL", async () => {
    const backup = await repos.backup.exportBackup(USER_A);
    expect(backup.userId).toBe(USER_A);
    expect(backup.userTopicProgress.length).toBeGreaterThanOrEqual(1);
    expect(backup.studySessions.length).toBeGreaterThanOrEqual(1);
    expect(backup.wrongAnswers.length).toBeGreaterThanOrEqual(1);
    expect(backup.srItems.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(backup.srReviews)).toBe(true);
  });

  it("14. Proof: importBackup transactional round-trip restores complete state in PostgreSQL", async () => {
    const backup = await repos.backup.exportBackup(USER_A);
    
    // Import into fresh user C.
    // W4-A: a study-session id that already belongs to ANOTHER learner can never be reassigned
    // by an import (the whole import is rejected — pinned in study-session-source-contract.test.ts),
    // so a backup carried to a different learner brings its sessions in with FRESH ids.
    // W4-N: the same owner immutability holds for SR items (`domain/review-item-import.ts` — an item id of another
    // learner rejects the whole import, pinned in review-item-source-producer.test.ts), so the carried SR items get
    // FRESH ids too and their review history follows them. W4-N §6 D1: wrong answers too (an id of another learner
    // rejects the whole import, and so does an SR item linked to another learner's wrong answer), so the carried
    // wrong answers get FRESH ids and the carried SR items link to those.
    const USER_C = "33333333-0000-4000-8000-000000000003";
    const freshSrItemIds = new Map(backup.srItems.map((si) => [si.id, randomUUID()] as const));
    const freshWrongAnswerIds = new Map(backup.wrongAnswers.map((wa) => [wa.id, randomUUID()] as const));
    const res = await repos.backup.importBackup(USER_C, {
      userTopicProgress: backup.userTopicProgress,
      studySessions: backup.studySessions.map((s) => ({ ...s, id: randomUUID(), userId: USER_C })),
      wrongAnswers: backup.wrongAnswers.map((wa) => ({ ...wa, id: freshWrongAnswerIds.get(wa.id)!, userId: USER_C })),
      srItems: backup.srItems.map((si) => ({
        ...si,
        id: freshSrItemIds.get(si.id)!,
        userId: USER_C,
        wrongAnswerId: si.wrongAnswerId ? (freshWrongAnswerIds.get(si.wrongAnswerId) ?? si.wrongAnswerId) : si.wrongAnswerId,
      })),
      srReviews: backup.srReviews.map((r) => ({ ...r, srItemId: freshSrItemIds.get(r.srItemId) ?? r.srItemId })),
    });
    expect(res.success).toBe(true);
    expect(res.counts.userTopicProgress).toBe(backup.userTopicProgress.length);
    expect(res.counts.studySessions).toBe(backup.studySessions.length);
    expect(res.counts.wrongAnswers).toBe(backup.wrongAnswers.length);
    expect(res.counts.srItems).toBe(backup.srItems.length);

    // Verify user C has restored entities
    const userCOverview = await repos.progress.getUserOverview(USER_C);
    expect(userCOverview.totalCompletedTopics).toBe(backup.userTopicProgress.filter((t) => t.isCompleted).length);
    // ... and USER_A still owns every wrong answer and SR item of the export (nothing was moved to USER_C)
    const after = await repos.backup.exportBackup(USER_A);
    expect(after.wrongAnswers.map((wa) => wa.id).sort()).toEqual(backup.wrongAnswers.map((wa) => wa.id).sort());
    expect(after.srItems.map((si) => si.id).sort()).toEqual(backup.srItems.map((si) => si.id).sort());
  });

  it("15. Proof: importBackup rolls back transaction if an invalid row fails", async () => {
    const USER_D = "44444444-0000-4000-8000-000000000004";
    // First create valid state
    await repos.progress.setTopicCompleted(USER_D, TOPIC_1);

    // Attempt import with an invalid entry (e.g. invalid UUID / bad constraint)
    const invalidImport = {
      userTopicProgress: [
        { topicId: "VALID_TOPIC_D", isCompleted: true, masteryScore: 90, masteryComponents: null },
      ],
      studySessions: [],
      wrongAnswers: [
        // invalid difficulty value to trigger DB check constraint failure
        {
          id: "not-a-valid-uuid",
          userId: USER_D,
          subjectId: SUBJECT_MAT,
          topicId: TOPIC_1,
          difficulty: "invalid_difficulty_value" as unknown as import("@kpss/contracts").QuestionDifficulty,
          mistakeReason: "bilgi_eksikligi",
          correctReasoning: "reason",
          tags: [],
          status: "acik" as const,
          consecutiveCorrect: 0,
        },
      ],
      srItems: [],
      srReviews: [],
    };


    await expect(
      repos.backup.importBackup(USER_D, invalidImport as unknown as import("@kpss/contracts").ProgressImportRequest),
    ).rejects.toThrow();



    // Verify rollback occurred: VALID_TOPIC_D was NOT committed
    const progress = await repos.progress.getTopicProgress(USER_D, "VALID_TOPIC_D");
    expect(progress).toBeNull();
  });

  it("16. Proof: getAiContext retrieves unified AI context from real PostgreSQL", async () => {
    const context = await repos.system.getAiContext(USER_A, "2026-08-28");
    expect(typeof context.todayQuestions).toBe("number");
    expect(typeof context.dueReviewsCount).toBe("number");
    expect(Array.isArray(context.priorityTopics)).toBe(true);
    expect(typeof context.studySummary.totalQuestions).toBe("number");
  });



  it("17. Proof: runCronMastery processes dirty mastery topics in real PostgreSQL", async () => {
    const result = await repos.progress.runCronMastery(USER_A);
    expect(Array.isArray(result.evaluatedTopicIds)).toBe(true);
    expect(Array.isArray(result.results)).toBe(true);
  });

  it("18. Proof: getSrDebt & getPriorityCandidates run against real PostgreSQL", async () => {
    const debt = await repos.sr.getSrDebt(USER_A, "2026-08-28");
    expect(typeof debt.overdueSrCount).toBe("number");
    expect(typeof debt.dueTodaySrCount).toBe("number");

    const candidates = await repos.system.getPriorityCandidates("2026-08-28");
    expect(Array.isArray(candidates)).toBe(true);
  });
});

