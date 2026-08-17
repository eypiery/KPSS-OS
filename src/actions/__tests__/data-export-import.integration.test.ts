import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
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
  tasks,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";
import { exportDataJsonCore } from "@/application/data-export";
import { importDataJsonCore } from "@/application/data-import";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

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
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, uid));
  await db.delete(settings).where(eq(settings.userId, uid));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, uid));
}

let sourceUserId: string;
let targetUserId: string;
let dbAvailable = false;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  sourceUserId = await createTestAuthUser();
  targetUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(sourceUserId).catch(() => {});
  await deleteTestAuthUser(targetUserId).catch(() => {});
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

    // P1-B: subjects/topics global katalog — round-trip testi gerçek bir
    // konu kullanır ve KASITLI olarak bir user_topic_progress satırı da
    // kurar (tamamlanmış + hakimiyet skoru), export/import'un bu YENİ
    // tabloyu doğru taşıdığını kanıtlamak için.
    const [{ id: topicId, subjectId }] = await pickTopicFixtures(1);
    const subject = { id: subjectId };
    const topic = { id: topicId };

    await db.insert(userTopicProgress).values({
      userId: sourceUserId,
      topicId,
      isCompleted: true,
      masteryScore: 72,
      masteryComponents: { accuracy: 80, srLevel: 60, exam: null },
    });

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

    // `trg_topic_create_sr` (migration 0018) yukarıdaki `userTopicProgress`
    // INSERT'inde (isCompleted=true) zaten otomatik bir "konu" sr_item
    // satırı açtı — elle ikinci bir tane eklemek unique(user_id, topic_id)
    // where ref_type='konu' and status='aktif' kısıtını ihlal ederdi.
    const [srItemTopic] = await db
      .select({ id: srItems.id, currentStep: srItems.currentStep })
      .from(srItems)
      .where(and(eq(srItems.userId, sourceUserId), eq(srItems.topicId, topic.id), eq(srItems.refType, "konu")));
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
      perSubject: {},
      streak: 1,
    });

    // --- Dışa aktar ---
    const exported = await withRlsDb(sourceUserId, (tx) => exportDataJsonCore(tx, sourceUserId));
    expect(exported.version).toBe(2);
    expect(exported.userTopicProgress).toHaveLength(1);
    expect(exported.userTopicProgress[0]).toMatchObject({
      topicId: topic.id,
      isCompleted: true,
      masteryScore: 72,
    });
    expect(exported.tasks).toHaveLength(2);
    expect(exported.examSubjectResults).toHaveLength(1);
    // Generated `net` dışa aktarıma dahil (okuma amaçlı tam sadakat) ama sayısal olarak doğru.
    expect(Number(exported.examSubjectResults[0].net)).toBeCloseTo(25 - 4 / 4, 5);
    expect(exported.wrongAnswers).toHaveLength(1);
    expect(exported.wrongAnswers[0]).toMatchObject({ status: "cozuldu", consecutiveCorrect: 2 });
    expect(exported.srItems).toHaveLength(2); // konu + trigger'ın açtığı yanlis
    expect(exported.srReviews).toHaveLength(3); // 1 (konu) + 2 (yanlis)

    // Kaynağı sil: gerçek "restore to fresh project" senaryosunda kaynak ve
    // hedef ASLA aynı veritabanında eşzamanlı var olmaz. `id` sadakati (FK
    // bütünlüğü için bilinçli tasarım) yalnızca bu koşulda güvenlidir —
    // aksi halde `id` GLOBAL primary key olduğundan burada (tek DB'de test
    // amaçlı kaynak+hedef bir arada) yapay bir çakışma üretir.
    await deleteAllForUser(sourceUserId);

    // --- Boş hedef hesaba içe aktar ---
    await withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, exported));

    // P1-B: subjects/topics artık import ETMEZ (global katalog); yalnızca
    // kullanıcının kendi user_topic_progress'i taşınır.
    const importedProgress = await db
      .select()
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, targetUserId));
    expect(importedProgress).toHaveLength(1);
    expect(importedProgress[0]).toMatchObject({ topicId: topic.id, isCompleted: true, masteryScore: 72 });
    expect(importedProgress[0].userId).toBe(targetUserId); // user_id oturuma zorlanmış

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
    // `trg_wa_create_sr`/`trg_topic_create_sr`nin taze açtığı öğeler silinip
    // gerçek dışa aktarılan öğelerle değiştirildiğini doğrula (adım/gecikme
    // geçmişi korunur — P1-B'de "konu" tarafı artık user_topic_progress
    // INSERT'inin tetiklediği trigger üzerinden geçiyor, aynı sadakat riski).
    const importedYanlisSrItem = importedSrItems.find((i) => i.refType === "yanlis");
    expect(importedYanlisSrItem?.currentStep).toBe(yanlisSrItem.currentStep);
    const importedKonuSrItem = importedSrItems.find((i) => i.refType === "konu");
    expect(importedKonuSrItem?.currentStep).toBe(srItemTopic.currentStep);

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
    expect(importedDailyMetrics).toHaveLength(1);
  }, 45_000);

  it("hedef hesapta zaten veri varsa içe aktarımı reddeder, hiçbir şey silmez/üzerine yazmaz", async () => {
    if (!dbAvailable) {
      skipMessage("import — boş-hesap koruması");
      return;
    }

    // P1-B: subjects global katalog olduğundan "hesapta zaten veri var"
    // sinyali artık gerçekten kullanıcıya özel bir tablodan (settings)
    // gelmeli — subjects her zaman dolu olduğundan boşluk sinyali veremez.
    const [existingSettings] = await db
      .insert(settings)
      .values({ userId: targetUserId, targetNetTotal: "90.00", targetNets: {} })
      .returning({ id: settings.id });

    const fakeExport = {
      version: 2 as const,
      exportedAt: new Date().toISOString(),
      settings: [],
      userTopicProgress: [],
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
    const stillThere = await db.select().from(settings).where(eq(settings.userId, targetUserId));
    expect(stillThere).toHaveLength(1);
    expect(stillThere[0].id).toBe(existingSettings.id);
  });

  it("P1-B §13 — eski (v1, `version` alanı yok) export'taki `topics` satırlarından user_topic_progress türetir, subjects/topics'i asla import etmez", async () => {
    if (!dbAvailable) {
      skipMessage("import — legacy (v1) backward compatibility");
      return;
    }

    const [{ id: topicId }] = await pickTopicFixtures(1);
    const [otherTopic] = await pickTopicFixtures(1);

    // v1 export şekli: `topics` satırları completion/mastery taşır, `version`/
    // `userTopicProgress` alanları hiç yok (bkz. application/data-import.ts
    // `deriveLegacyUserTopicProgress`). Gerçek bir v1 hesabında tamamlanmış
    // bir konu için `srItems` içinde bu konuya ait gerçek (ve muhtemelen
    // adım-ilerlemiş) bir "konu" maddesi de bulunurdu — bu test onu da taşır,
    // çünkü `importDataJsonCore` "konu" tarafında `wrongAnswers`/"yanlis" ile
    // BİREBİR AYNI deseni izler: `user_topic_progress` INSERT'i
    // `trg_topic_create_sr`'ı tetikleyip TAZE (adım=1) bir sr_item açar, bu
    // taze madde hemen silinir ve yerine `data.srItems`'taki OTORİTER
    // (gerçek adım geçmişini taşıyan) satır eklenir — sadakat garantisi
    // (bkz. data-import.ts satır ~191-197 yorumu). `currentStep: 3` bilerek
    // trigger'ın varsayılanından (1) FARKLI seçildi: testin gerçekten
    // OTORİTER satırı doğruladığını, trigger'ın taze varsayılanını değil.
    const legacyExport = {
      exportedAt: new Date().toISOString(),
      settings: [],
      // Sinyal taşımayan (is_completed=false, mastery=0) legacy satır
      // BİLEREK atlanmalı (lazy-create felsefesiyle tutarlı — Phase1 plan §14).
      topics: [
        { id: topicId, isCompleted: true, masteryScore: 65, masteryComponents: { accuracy: 70, srLevel: 60, exam: null } },
        { id: otherTopic.id, isCompleted: false, masteryScore: 0, masteryComponents: null },
      ],
      programDays: [],
      tasks: [],
      studySessions: [],
      exams: [],
      examSubjectResults: [],
      examTopicResults: [],
      wrongAnswers: [],
      srItems: [
        {
          id: randomUUID(),
          userId: targetUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
          refType: "konu" as const,
          topicId,
          wrongAnswerId: null,
          currentStep: 3,
          nextReviewDate: "2026-08-01",
          status: "aktif" as const,
          lapseCount: 0,
        },
      ],
      srReviews: [],
      insights: [],
      dailyMetrics: [],
    };

    await withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, legacyExport));

    const progress = await db
      .select()
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, targetUserId));
    // Yalnızca gerçek sinyal taşıyan satır (topicId) türetildi; sinyalsiz
    // olan (otherTopic, is_completed=false + mastery=0) atlandı.
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({ topicId, isCompleted: true, masteryScore: 65 });

    // `trg_topic_create_sr`nin türetilmiş satır için açtığı TAZE (adım=1)
    // madde silinip yerine yukarıdaki OTORİTER (adım=3) satır geldi.
    const srRows = await db.select().from(srItems).where(eq(srItems.userId, targetUserId));
    expect(srRows).toHaveLength(1);
    expect(srRows[0]).toMatchObject({ refType: "konu", topicId, status: "aktif", currentStep: 3 });
  });
});
