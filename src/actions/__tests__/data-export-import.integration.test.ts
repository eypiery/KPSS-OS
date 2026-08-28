import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
  programDays,
  settings,
  srItems,
  srReviews,
  studySessions,
  subjects,
  tasks,
  topics,
  wrongAnswers,
} from "@/db/schema";
import { exportDataJsonCore } from "../data-export";
import { importDataJsonCore } from "../data-import";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * S4-C — Implementation Plan S4 "JSON export→import round-trip veri
 * bütünlüğü". Kaynak kullanıcıda 14 tablonun TAMAMINA dokunan (self-referans
 * `tasks.carried_from_task_id` ve generated `exam_subject_results.net` dahil)
 * bir veri kümesi kurulur; dışa aktarım başka (boş) bir hedef kullanıcıya
 * içe aktarılır ve satır sayıları + kritik alanlar doğrulanır. Ayrıca
 * kullanıcı onaylı güvenlik kararı: dolu bir hesaba içe aktarım reddedilir.
 */
async function deleteAllForUser(uid: string) {
  await db.delete(insights).where(eq(insights.userId, uid));
  await db.delete(srReviews).where(eq(srReviews.userId, uid));
  await db.delete(srItems).where(eq(srItems.userId, uid));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, uid));
  await db.delete(examTopicResults).where(eq(examTopicResults.userId, uid));
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, uid));
  await db.delete(exams).where(eq(exams.userId, uid));
  await db.delete(studySessions).where(eq(studySessions.userId, uid));
  await db.delete(tasks).where(eq(tasks.userId, uid));
  await db.delete(programDays).where(eq(programDays.userId, uid));
  await db.delete(topics).where(eq(topics.userId, uid));
  await db.delete(subjects).where(eq(subjects.userId, uid));
  await db.delete(settings).where(eq(settings.userId, uid));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, uid));
}

const sourceUserId = randomUUID();
const targetUserId = randomUUID();
let dbAvailable = false;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await deleteAllForUser(sourceUserId);
  await deleteAllForUser(targetUserId);
});

describe("exportDataJsonCore / importDataJsonCore — round-trip", () => {
  it("14 tablonun tamamını (öz-referans ve generated kolon dahil) boş bir hedef hesaba doğru aktarır", async () => {
    if (!dbAvailable) {
      skipMessage("export/import round-trip");
      return;
    }

    // --- Kaynak veri kurulumu ---
    await db.insert(settings).values({
      userId: sourceUserId,
      examDate: "2026-10-04",
      targetNetTotal: "90.00",
      targetNets: {},
    });

    const [subject] = await db
      .insert(subjects)
      .values({
        userId: sourceUserId,
        name: `Round-trip Ders ${randomUUID()}`,
        category: "gy",
        examQuestionCount: 30,
        color: "blue",
        sortOrder: 1,
      })
      .returning({ id: subjects.id });

    const [topic] = await db
      .insert(topics)
      .values({ userId: sourceUserId, subjectId: subject.id, name: `Konu ${randomUUID()}`, sortOrder: 1 })
      .returning({ id: topics.id });

    const [day1] = await db
      .insert(programDays)
      .values({ userId: sourceUserId, date: "2026-07-15", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    const [day2] = await db
      .insert(programDays)
      .values({ userId: sourceUserId, date: "2026-07-16", dayNumber: 2, phase: "temel" })
      .returning({ id: programDays.id });

    // Öz-referans: originalTask gün1'de "devredildi", carriedTask gün2'de onu devralıyor.
    const [originalTask] = await db
      .insert(tasks)
      .values({
        userId: sourceUserId,
        programDayId: day1.id,
        type: "tekrar",
        title: "Devreden görev",
        status: "devredildi",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });
    await db.insert(tasks).values({
      userId: sourceUserId,
      programDayId: day2.id,
      type: "tekrar",
      title: "Devreden görev",
      status: "bekliyor",
      carriedFromTaskId: originalTask.id,
      carryCount: 1,
      sortOrder: 1,
    });

    await db.insert(studySessions).values({
      userId: sourceUserId,
      date: "2026-07-15",
      subjectId: subject.id,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });

    const [exam] = await db
      .insert(exams)
      .values({ userId: sourceUserId, date: "2026-07-20", name: "Deneme 1", type: "genel_deneme", totalQuestions: 120 })
      .returning({ id: exams.id });
    // `net` generated kolon — insert'e verilmiyor, DB hesaplıyor.
    await db.insert(examSubjectResults).values({
      userId: sourceUserId,
      examId: exam.id,
      subjectId: subject.id,
      correct: 25,
      wrong: 4,
      blank: 1,
    });
    await db.insert(examTopicResults).values({
      userId: sourceUserId,
      examId: exam.id,
      topicId: topic.id,
      correctCount: 8,
      wrongCount: 2,
      blankCount: 0,
    });

    const [wrongAnswer] = await db
      .insert(wrongAnswers)
      .values({
        userId: sourceUserId,
        subjectId: subject.id,
        topicId: topic.id,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test",
      })
      .returning({ id: wrongAnswers.id });

    const [srItemTopic] = await db
      .insert(srItems)
      .values({
        userId: sourceUserId,
        refType: "konu",
        topicId: topic.id,
        currentStep: 1,
        nextReviewDate: "2026-07-16",
        status: "aktif",
      })
      .returning({ id: srItems.id });
    await db.insert(srReviews).values({
      userId: sourceUserId,
      srItemId: srItemTopic.id,
      result: "hatirladim",
      stepBefore: 1,
      stepAfter: 3,
    });

    // `trg_wa_create_sr` (S2, migration 0006) yukarıdaki wrong_answers INSERT'inde
    // zaten otomatik bir "yanlis" sr_item satırı açtı. Bu satıra iki "hatirladim"
    // tekrarı uygulanır ki `trg_wa_resolve` (Bölüm 11.3) `wrong_answers`ı
    // `consecutive_correct=2`/`status='cozuldu'`ya getirsin — import'un bu
    // sapmış (varsayılan olmayan) durumu doğru geri yüklediğini kanıtlamak için
    // (yalnızca "hata vermiyor" değil, "doğru değeri üretiyor" doğrulanır).
    const [yanlisSrItem] = await db
      .select({ id: srItems.id, currentStep: srItems.currentStep })
      .from(srItems)
      .where(eq(srItems.wrongAnswerId, wrongAnswer.id));
    await db.insert(srReviews).values([
      { userId: sourceUserId, srItemId: yanlisSrItem.id, result: "hatirladim", stepBefore: 1, stepAfter: 3 },
      { userId: sourceUserId, srItemId: yanlisSrItem.id, result: "hatirladim", stepBefore: 3, stepAfter: 7 },
    ]);
    const [sourceWrongAnswerAfterReviews] = await db
      .select({ status: wrongAnswers.status, consecutiveCorrect: wrongAnswers.consecutiveCorrect })
      .from(wrongAnswers)
      .where(eq(wrongAnswers.id, wrongAnswer.id));
    // Trigger'ın gerçekten sapma ürettiğini doğrula (aksi halde aşağıdaki
    // "korunuyor" iddiası anlamsız olurdu — varsayılan zaten 'acik'/0 olurdu).
    expect(sourceWrongAnswerAfterReviews).toMatchObject({ status: "cozuldu", consecutiveCorrect: 2 });

    await db.insert(insights).values({
      userId: sourceUserId,
      type: "zayif_konu",
      severity: "uyari",
      title: "Test içgörü",
      body: "Test gövde",
      ruleKey: "R1",
      dedupeKey: `R1:test:${randomUUID()}`,
    });

    await db.insert(dailyMetrics).values({
      userId: sourceUserId,
      date: "2026-07-15",
      totalQuestions: 999,
      perSubject: {},
      streak: 1,
    });

    // --- Dışa aktar ---
    const exported = await withRlsDb(sourceUserId, (tx) => exportDataJsonCore(tx, sourceUserId));
    expect(exported.subjects).toHaveLength(1);
    expect(exported.tasks).toHaveLength(2);
    expect(exported.examSubjectResults).toHaveLength(1);
    // Generated `net` dışa aktarıma dahil (okuma amaçlı tam sadakat) ama sayısal olarak doğru.
    expect(Number(exported.examSubjectResults[0].net)).toBeCloseTo(25 - 4 / 4, 5);
    expect(exported.wrongAnswers).toHaveLength(1);
    expect(exported.wrongAnswers[0]).toMatchObject({ status: "cozuldu", consecutiveCorrect: 2 });
    expect(exported.srItems).toHaveLength(2); // konu + trigger'ın açtığı yanlis
    expect(exported.srReviews).toHaveLength(3); // 1 (konu) + 2 (yanlis)
    expect(exported.dailyMetrics.length).toBeGreaterThan(0);
    expect(exported.dailyMetrics.find((row) => row.date === "2026-07-15")?.totalQuestions).toBe(10);

    // Kaynağı sil: gerçek "restore to fresh project" senaryosunda kaynak ve
    // hedef ASLA aynı veritabanında eşzamanlı var olmaz. `id` sadakati (FK
    // bütünlüğü için bilinçli tasarım) yalnızca bu koşulda güvenlidir —
    // aksi halde `id` GLOBAL primary key olduğundan burada (tek DB'de test
    // amaçlı kaynak+hedef bir arada) yapay bir çakışma üretir.
    await deleteAllForUser(sourceUserId);

    // --- Boş hedef hesaba içe aktar ---
    await withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, exported));

    const importedSubjects = await db.select().from(subjects).where(eq(subjects.userId, targetUserId));
    expect(importedSubjects).toHaveLength(1);
    expect(importedSubjects[0].id).toBe(subject.id); // ID sadakati (FK bütünlüğü için)
    expect(importedSubjects[0].userId).toBe(targetUserId); // user_id oturuma zorlanmış

    const importedTasks = await db.select().from(tasks).where(eq(tasks.userId, targetUserId));
    expect(importedTasks).toHaveLength(2);
    const importedCarried = importedTasks.find((t) => t.carriedFromTaskId !== null);
    expect(importedCarried?.carriedFromTaskId).toBe(originalTask.id);

    const importedExamResults = await db
      .select()
      .from(examSubjectResults)
      .where(eq(examSubjectResults.userId, targetUserId));
    expect(importedExamResults).toHaveLength(1);
    // DB tarafında yeniden generated edildi, kaynakla aynı değer.
    expect(Number(importedExamResults[0].net)).toBeCloseTo(25 - 4 / 4, 5);

    const importedSrItems = await db.select().from(srItems).where(eq(srItems.userId, targetUserId));
    expect(importedSrItems).toHaveLength(2);
    // `trg_wa_create_sr`nin taze açtığı "yanlis" öğe silinip gerçek dışa
    // aktarılan öğeyle değiştirildiğini doğrula (adım/gecikme geçmişi korunur).
    const importedYanlisSrItem = importedSrItems.find((i) => i.refType === "yanlis");
    expect(importedYanlisSrItem?.currentStep).toBe(yanlisSrItem.currentStep);

    const importedSrReviews = await db.select().from(srReviews).where(eq(srReviews.userId, targetUserId));
    expect(importedSrReviews).toHaveLength(3);

    const importedWrongAnswers = await db.select().from(wrongAnswers).where(eq(wrongAnswers.userId, targetUserId));
    expect(importedWrongAnswers).toHaveLength(1);
    // KRİTİK: `trg_wa_resolve`, yukarıdaki `srReviews` içe aktarımı sırasında
    // bu satırı sıfırdan yeniden hesaplamaya çalışır; import'un düzeltici
    // geri-yazması olmasaydı bu değerler kaynaktan sapabilirdi (bkz. data-import.ts).
    expect(importedWrongAnswers[0]).toMatchObject({ status: "cozuldu", consecutiveCorrect: 2 });

    const importedInsights = await db.select().from(insights).where(eq(insights.userId, targetUserId));
    expect(importedInsights).toHaveLength(1);

    const importedDailyMetrics = await db
      .select()
      .from(dailyMetrics)
      .where(eq(dailyMetrics.userId, targetUserId));
    expect(importedDailyMetrics).toHaveLength(0);
  }, 45_000);

  it("hedef hesapta zaten veri varsa içe aktarımı reddeder, hiçbir şey silmez/üzerine yazmaz", async () => {
    if (!dbAvailable) {
      skipMessage("import — boş-hesap koruması");
      return;
    }

    const [existingSubject] = await db
      .insert(subjects)
      .values({
        userId: targetUserId,
        name: `Mevcut Ders ${randomUUID()}`,
        category: "gy",
        examQuestionCount: 30,
        color: "blue",
        sortOrder: 1,
      })
      .returning({ id: subjects.id });

    const fakeExport = {
      exportedAt: new Date().toISOString(),
      settings: [],
      subjects: [],
      topics: [],
      programDays: [],
      tasks: [],
      studySessions: [],
      exams: [],
      examSubjectResults: [],
      examTopicResults: [],
      wrongAnswers: [],
      srItems: [],
      srReviews: [],
      insights: [],
      dailyMetrics: [],
    };

    await expect(
      withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, fakeExport)),
    ).rejects.toThrow(/boş bir hesapta/);

    // Mevcut veri dokunulmadan duruyor.
    const stillThere = await db.select().from(subjects).where(eq(subjects.userId, targetUserId));
    expect(stillThere).toHaveLength(1);
    expect(stillThere[0].id).toBe(existingSubject.id);
  });
});
