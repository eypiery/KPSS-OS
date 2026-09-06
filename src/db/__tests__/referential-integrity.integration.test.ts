import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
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
  userTopicProgress,
  workbookCards,
  wrongAnswers,
} from "@/db/schema/legacy";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "./test-db";

/**
 * P1-G Exit Gate #1 — "Account Deletion & Referential Integrity Hardening"
 * (migration 0026). Bu dosya migration'ın İKİ garantisini gerçek entegrasyon
 * kanıtıyla doğrular:
 *
 *   1) Composite ownership FK'ler (`(child_id, user_id) → parent(id,
 *      user_id)`) — user A, user B'nin gerçek bir parent id'sini bilse
 *      bile kendi child satırına bağlayamaz. Kanıt SEVİYESİ: hatanın
 *      SPESİFİK FK constraint adını içerdiği doğrulanır (RLS/app validation
 *      değil, DB FK nedeniyle reddedildiğinin somut kanıtı).
 *   2) `auth.users` cascade — gerçek bir Admin API `deleteUser()` çağrısı,
 *      geniş bir user-owned graph'ı (CASCADE-inheriting 3 çocuk dahil) tek
 *      seferde, diğer kullanıcıya dokunmadan temizler.
 *
 * Servis-role `db` BİLEREK kullanılıyor (RLS bypass) — böylece reddedilme
 * SEBEBİNİN yalnızca FK olduğu, RLS'in hiç devrede olmadığı netleşiyor.
 */
let dbAvailable = false;

/**
 * İstenen insert'in TAM OLARAK verilen FK constraint adıyla reddedildiğini
 * kanıtlar (RLS/app validation değil). postgres-js hatası Drizzle'ın
 * kendi "Failed query" hatasının `.cause` zincirinde yaşar — üst seviye
 * `Error.toString()` yalnızca sorguyu gösterir, gerçek Postgres mesajını
 * (constraint adı dahil) DEĞİL; bu yüzden `.cause` zinciri elle gezilir.
 */
async function expectFkRejection(insertFn: () => Promise<unknown>, constraintName: string) {
  let caught: unknown;
  try {
    await insertFn();
  } catch (err) {
    caught = err;
  }
  expect(caught, `${constraintName} ihlali bekleniyordu ama insert başarılı oldu`).toBeDefined();

  const messages: string[] = [];
  let current: unknown = caught;
  while (current instanceof Error) {
    messages.push(current.message);
    current = current.cause;
  }
  expect(messages.join(" | ")).toContain(constraintName);
}

describe("Composite ownership FK — cross-user parent reddi (migration 0026)", () => {
  let userA: string;
  let userB: string;
  let topic: TopicFixture;

  let dayA: string;
  let dayB: string;
  let taskB: string;
  let examB: string;
  let waBDangling: string; // B'ye ait, kendi sr_item'ı BİLEREK silinmiş (unique(wrong_answer_id) ile çakışmasın diye)
  let srItemB: string;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userA = await createTestAuthUser();
    userB = await createTestAuthUser();
    [topic] = await pickTopicFixtures(1);

    const [dA] = await db
      .insert(programDays)
      .values({ userId: userA, date: "2031-05-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    dayA = dA.id;
    const [dB] = await db
      .insert(programDays)
      .values({ userId: userB, date: "2031-05-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    dayB = dB.id;

    const [tB] = await db
      .insert(tasks)
      .values({ userId: userB, programDayId: dayB, type: "tekrar", title: "B task", sortOrder: 1 })
      .returning({ id: tasks.id });
    taskB = tB.id;

    const [eB] = await db
      .insert(exams)
      .values({ userId: userB, name: "B exam", type: "genel_deneme", totalQuestions: 100 })
      .returning({ id: exams.id });
    examB = eB.id;

    const [wB1] = await db
      .insert(wrongAnswers)
      .values({ userId: userB, subjectId: topic.subjectId, topicId: topic.id, mistakeReason: "dikkat_hatasi", correctReasoning: "x" })
      .returning({ id: wrongAnswers.id });
    // `trg_wa_create_sr` bu wrong_answer için otomatik bir sr_item açtı —
    // `sr_items.wrong_answer_id` kendi tek-kolonlu unique(1:1) kısıtına
    // sahip; cross-user testi SAF FK ihlaliyle sınırlı tutmak için bu
    // otomatik satırı hemen siliyoruz (unique slotu boşaltılır).
    waBDangling = wB1.id;
    await db.delete(srItems).where(eq(srItems.wrongAnswerId, waBDangling));

    const [wB2] = await db
      .insert(wrongAnswers)
      .values({ userId: userB, subjectId: topic.subjectId, topicId: topic.id, mistakeReason: "dikkat_hatasi", correctReasoning: "x" })
      .returning({ id: wrongAnswers.id });
    const [siB] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.wrongAnswerId, wB2.id));
    srItemB = siB.id;
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    for (const uid of [userA, userB]) {
      await db.delete(srReviews).where(eq(srReviews.userId, uid));
      await db.delete(srItems).where(eq(srItems.userId, uid));
      await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, uid));
      await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, uid));
      await db.delete(examTopicResults).where(eq(examTopicResults.userId, uid));
      await db.delete(exams).where(eq(exams.userId, uid));
      await db.delete(studySessions).where(eq(studySessions.userId, uid));
      await db.delete(tasks).where(eq(tasks.userId, uid));
      await db.delete(programDays).where(eq(programDays.userId, uid));
    }
    await deleteTestAuthUser(userA).catch(() => {});
    await deleteTestAuthUser(userB).catch(() => {});
  });

  it("tasks.program_day_id — A, B'nin program_day'ine görev bağlayamaz", async () => {
    if (!dbAvailable) return skipMessage("composite FK — tasks.program_day_id");
    await expectFkRejection(
      () => db.insert(tasks).values({ userId: userA, programDayId: dayB, type: "tekrar", title: "sızma", sortOrder: 90 }),
      "tasks_program_day_id_user_id_fk",
    );
  });

  it("tasks.carried_from_task_id — A, B'nin görevinden devir gösteremez", async () => {
    if (!dbAvailable) return skipMessage("composite FK — tasks.carried_from_task_id");
    await expectFkRejection(
      () =>
        db.insert(tasks).values({
          userId: userA,
          programDayId: dayA,
          carriedFromTaskId: taskB,
          type: "tekrar",
          title: "sızma",
          sortOrder: 91,
        }),
      "tasks_carried_from_task_id_user_id_fk",
    );
  });

  it("study_sessions.task_id — A, B'nin görevine çalışma kaydı bağlayamaz", async () => {
    if (!dbAvailable) return skipMessage("composite FK — study_sessions.task_id");
    await expectFkRejection(
      () =>
        db.insert(studySessions).values({
          userId: userA,
          subjectId: topic.subjectId,
          topicId: topic.id,
          taskId: taskB,
          questionCount: 10,
          correct: 10,
          wrong: 0,
          blank: 0,
        }),
      "study_sessions_task_id_user_id_fk",
    );
  });

  it("wrong_answers.exam_id — A, B'nin denemesine yanlış bağlayamaz", async () => {
    if (!dbAvailable) return skipMessage("composite FK — wrong_answers.exam_id");
    await expectFkRejection(
      () =>
        db.insert(wrongAnswers).values({
          userId: userA,
          subjectId: topic.subjectId,
          topicId: topic.id,
          mistakeReason: "dikkat_hatasi",
          correctReasoning: "sızma",
          examId: examB,
        }),
      "wrong_answers_exam_id_user_id_fk",
    );
  });

  it("sr_items.wrong_answer_id — A, B'nin yanlışına SR maddesi bağlayamaz", async () => {
    if (!dbAvailable) return skipMessage("composite FK — sr_items.wrong_answer_id");
    await expectFkRejection(
      () =>
        db.insert(srItems).values({
          userId: userA,
          refType: "yanlis",
          wrongAnswerId: waBDangling,
          currentStep: 1,
          nextReviewDate: "2031-01-01",
          status: "aktif",
        }),
      "sr_items_wrong_answer_id_user_id_fk",
    );
  });

  it("sr_reviews.sr_item_id — A, B'nin SR maddesine tekrar kaydı giremez", async () => {
    if (!dbAvailable) return skipMessage("composite FK — sr_reviews.sr_item_id");
    await expectFkRejection(
      () =>
        db.insert(srReviews).values({
          userId: userA,
          srItemId: srItemB,
          result: "hatirladim",
          stepBefore: 1,
          stepAfter: 3,
        }),
      "sr_reviews_sr_item_id_user_id_fk",
    );
  });

  it("exam_subject_results.exam_id — A, B'nin denemesine ders sonucu giremez", async () => {
    if (!dbAvailable) return skipMessage("composite FK — exam_subject_results.exam_id");
    await expectFkRejection(
      () =>
        db.insert(examSubjectResults).values({
          userId: userA,
          examId: examB,
          subjectId: topic.subjectId,
          correct: 10,
          wrong: 0,
          blank: 0,
        }),
      "exam_subject_results_exam_id_user_id_fk",
    );
  });

  it("exam_topic_results.exam_id — A, B'nin denemesine konu kırılımı giremez", async () => {
    if (!dbAvailable) return skipMessage("composite FK — exam_topic_results.exam_id");
    await expectFkRejection(
      () =>
        db.insert(examTopicResults).values({
          userId: userA,
          examId: examB,
          topicId: topic.id,
          correctCount: 5,
          wrongCount: 0,
          blankCount: 0,
        }),
      "exam_topic_results_exam_id_user_id_fk",
    );
  });

  it("direkt auth.users FK — var olmayan bir user_id ile settings INSERT'i reddedilir", async () => {
    if (!dbAvailable) return skipMessage("direct auth FK — settings");
    await expectFkRejection(
      () => db.insert(settings).values({ userId: randomUUID(), targetNetTotal: "90.00", targetNets: {} }),
      "settings_user_id_users_id_fk",
    );
  });

  describe("nullable composite parent — hâlâ geçerli (NULL kısıt tarafından etkilenmez)", () => {
    it("study_sessions.task_id = NULL geçerli kalır", async () => {
      if (!dbAvailable) return skipMessage("nullable — study_sessions.task_id");
      const [row] = await db
        .insert(studySessions)
        .values({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, taskId: null, questionCount: 5, correct: 5, wrong: 0, blank: 0 })
        .returning({ id: studySessions.id });
      expect(row.id).toBeTruthy();
    });

    it("wrong_answers.exam_id = NULL geçerli kalır", async () => {
      if (!dbAvailable) return skipMessage("nullable — wrong_answers.exam_id");
      const [row] = await db
        .insert(wrongAnswers)
        .values({ userId: userA, subjectId: topic.subjectId, topicId: topic.id, mistakeReason: "dikkat_hatasi", correctReasoning: "x", examId: null })
        .returning({ id: wrongAnswers.id });
      expect(row.id).toBeTruthy();
    });

    it("sr_items.wrong_answer_id = NULL geçerli kalır ('konu' tipi)", async () => {
      if (!dbAvailable) return skipMessage("nullable — sr_items.wrong_answer_id");
      const [otherTopic] = await pickTopicFixtures(2).then((rows) => [rows[1]]);
      const [row] = await db
        .insert(srItems)
        .values({
          userId: userA,
          refType: "konu",
          topicId: otherTopic.id,
          wrongAnswerId: null,
          currentStep: 1,
          nextReviewDate: "2031-01-01",
          status: "aktif",
        })
        .returning({ id: srItems.id });
      expect(row.id).toBeTruthy();
      await db.delete(srItems).where(eq(srItems.id, row.id));
    });

    it("tasks.carried_from_task_id = NULL geçerli kalır", async () => {
      if (!dbAvailable) return skipMessage("nullable — tasks.carried_from_task_id");
      const [row] = await db
        .insert(tasks)
        .values({ userId: userA, programDayId: dayA, carriedFromTaskId: null, type: "tekrar", title: "normal", sortOrder: 92 })
        .returning({ id: tasks.id });
      expect(row.id).toBeTruthy();
    });
  });
});

describe("auth.users CASCADE — gerçek Admin API deleteUser() entegrasyon kanıtı (migration 0026)", () => {
  let userC: string;
  let userD: string;
  let topic: TopicFixture;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userC = await createTestAuthUser();
    userD = await createTestAuthUser();
    [topic] = await pickTopicFixtures(1);
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    // userC zaten deleteUser() ile silindi (CASCADE onun TÜM verisini de
    // götürdü) — yalnızca userD'nin (etkilenmemesi beklenen) verisini temizle.
    await db.delete(srReviews).where(eq(srReviews.userId, userD));
    await db.delete(srItems).where(eq(srItems.userId, userD));
    await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userD));
    await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userD));
    await db.delete(examTopicResults).where(eq(examTopicResults.userId, userD));
    await db.delete(exams).where(eq(exams.userId, userD));
    await db.delete(insights).where(eq(insights.userId, userD));
    await db.delete(workbookCards).where(eq(workbookCards.userId, userD));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userD));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userD));
    await db.delete(studySessions).where(eq(studySessions.userId, userD));
    await db.delete(tasks).where(eq(tasks.userId, userD));
    await db.delete(programDays).where(eq(programDays.userId, userD));
    await db.delete(settings).where(eq(settings.userId, userD));
    await deleteTestAuthUser(userD).catch(() => {});
  });

  it("deleteUser(C) — C'nin TÜM user-owned graph'ını (CASCADE-miras çocuklar dahil) tek seferde temizler; D ve global katalog etkilenmez", async () => {
    if (!dbAvailable) {
      skipMessage("cascade delete — full graph");
      return;
    }

    // --- userC: geniş bir user-owned graph kur (15 tablonun mümkün olan tamamı). ---
    await db.insert(settings).values({ userId: userC, targetNetTotal: "90.00", targetNets: {} });

    const [dayC] = await db
      .insert(programDays)
      .values({ userId: userC, date: "2031-06-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    const [taskC] = await db
      .insert(tasks)
      .values({ userId: userC, programDayId: dayC.id, type: "soru_cozumu", title: "C task", targetQuestions: 10, sortOrder: 1 })
      .returning({ id: tasks.id });
    await db.insert(studySessions).values({
      userId: userC,
      subjectId: topic.subjectId,
      topicId: topic.id,
      taskId: taskC.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });
    // P1-G Exit Gate #2 — yukarıdaki studySessions INSERT'i artık (0028'in
    // invalidation trigger'ı sayesinde) bu (user,topic) için zaten bir
    // user_topic_progress stub satırı yaratmış olabilir; düz insert yerine
    // upsert (production'daki setTopicCompletedCore ile aynı desen).
    await db
      .insert(userTopicProgress)
      .values({ userId: userC, topicId: topic.id, isCompleted: true, masteryScore: 50 })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: { isCompleted: true, masteryScore: 50 },
      });
    await db.insert(dailyMetrics).values({ userId: userC, date: "2031-06-01", perSubject: {}, streak: 1 });

    const [examC] = await db
      .insert(exams)
      .values({ userId: userC, name: "C exam", type: "genel_deneme", totalQuestions: 100 })
      .returning({ id: exams.id });
    await db.insert(examSubjectResults).values({ userId: userC, examId: examC.id, subjectId: topic.subjectId, correct: 20, wrong: 4, blank: 0 });
    await db.insert(examTopicResults).values({ userId: userC, examId: examC.id, topicId: topic.id, correctCount: 5, wrongCount: 1, blankCount: 0 });

    await db.insert(insights).values({
      userId: userC,
      type: "zayif_konu",
      severity: "uyari",
      title: "C içgörü",
      body: "gövde",
      status: "aktif",
      ruleKey: "R1",
      dedupeKey: `R1:cascade-test:${randomUUID()}`,
    });

    await db.insert(wrongAnswers).values({ userId: userC, subjectId: topic.subjectId, topicId: topic.id, mistakeReason: "dikkat_hatasi", correctReasoning: "x" });
    // trg_wa_create_sr yukarıdaki wrong_answer için otomatik bir 'yanlis'
    // sr_item açtı. `sr_reviews`'ın gerçek bir parent'ı olsun diye YUKARIDA
    // (`user_topic_progress.isCompleted=true`) `trg_topic_create_sr`'nin
    // ZATEN otomatik açtığı 'konu' sr_item'ı kullanıyoruz — elle İKİNCİ bir
    // 'konu' sr_item eklemek `sr_items_active_topic_uniqueness`'ı ihlal eder.
    const [konuSrItemC] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.userId, userC), eq(srItems.refType, "konu")));
    await db.insert(srReviews).values({ userId: userC, srItemId: konuSrItemC.id, result: "hatirladim", stepBefore: 1, stepAfter: 3 });

    await db.insert(workbookCards).values({ userId: userC, topicId: topic.id, questionFace: "S", answerFace: "C" });

    // --- userD: küçük, bağımsız bir veri kümesi (izolasyon kanıtı). ---
    await db.insert(settings).values({ userId: userD, targetNetTotal: "80.00", targetNets: {} });
    const [dayD] = await db
      .insert(programDays)
      .values({ userId: userD, date: "2031-06-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    await db.insert(tasks).values({ userId: userD, programDayId: dayD.id, type: "tekrar", title: "D task", sortOrder: 1 });

    const subjectsBefore = (await db.select().from(subjects)).length;
    const topicsBefore = (await db.select().from(topics)).length;

    // --- Silme öncesi C'nin gerçekten yazıldığını doğrula (sağlıklı test kurulumu kanıtı). ---
    expect(await db.select({ id: settings.id }).from(settings).where(eq(settings.userId, userC))).toHaveLength(1);

    // --- GERÇEK Admin API deleteUser() — tek DELETE FROM auth.users statement'ı, cascade otomatik. ---
    await deleteTestAuthUser(userC);

    // --- C'nin auth.users satırı gitti. ---
    const authRows = await db.execute<{ id: string }>(sql`select id from auth.users where id = ${userC}::uuid`);
    expect(authRows).toHaveLength(0);

    // --- C'nin TÜM user-owned satırları gitti (doğrudan-FK'li 11 tablo). ---
    expect(await db.select({ id: settings.id }).from(settings).where(eq(settings.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: programDays.id }).from(programDays).where(eq(programDays.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: studySessions.id }).from(studySessions).where(eq(studySessions.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: userTopicProgress.id }).from(userTopicProgress).where(eq(userTopicProgress.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: dailyMetrics.id }).from(dailyMetrics).where(eq(dailyMetrics.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: exams.id }).from(exams).where(eq(exams.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: insights.id }).from(insights).where(eq(insights.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: workbookCards.id }).from(workbookCards).where(eq(workbookCards.userId, userC))).toHaveLength(0);
    expect(await db.select({ id: wrongAnswers.id }).from(wrongAnswers).where(eq(wrongAnswers.userId, userC))).toHaveLength(0);

    // --- CASCADE-miras 3 çocuk (kendi doğrudan FK'si YOK, parent cascade ile gitti). ---
    expect(await db.select().from(examSubjectResults).where(eq(examSubjectResults.userId, userC))).toHaveLength(0);
    expect(await db.select().from(examTopicResults).where(eq(examTopicResults.userId, userC))).toHaveLength(0);
    expect(await db.select().from(srReviews).where(eq(srReviews.userId, userC))).toHaveLength(0);

    // --- userD tamamen etkilenmemiş. ---
    expect(await db.select().from(settings).where(eq(settings.userId, userD))).toHaveLength(1);
    expect(await db.select().from(programDays).where(eq(programDays.userId, userD))).toHaveLength(1);
    expect(await db.select().from(tasks).where(eq(tasks.userId, userD))).toHaveLength(1);

    // --- Global katalog değişmedi. ---
    expect((await db.select().from(subjects)).length).toBe(subjectsBefore);
    expect((await db.select().from(topics)).length).toBe(topicsBefore);
  }, 45_000);
});
