import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, wrongAnswers, settings, userTopicProgress } from "@/db/schema/legacy";
import { importDataJsonCore } from "@/application/data-import";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * Red Team Wave 2 — C-04 §5 ("Defense against future service-role use").
 *
 * `importDataJsonCore` bir ÇEKİRDEK fonksiyondur: bugün yalnızca `withRlsDb`
 * (authenticated, RLS altında) ile çağrılıyor, ama ileride bir adapter onu
 * YANLIŞLIKLA yükseltilmiş (service-role, RLS BYPASS) bir transaction'la
 * çağırabilir. Bu test tam olarak o senaryoyu kurar: çekirdek, `db.transaction`
 * (service-role, `db/client.ts`) ile A kullanıcısı için çalıştırılır ve
 * B kullanıcısının verisine DOKUNMADIĞI doğrulanır.
 *
 * Kritik nokta: burada RLS KORUMA SAĞLAMAZ (service-role bypass eder) —
 * dolayısıyla geçen bir test, korumanın UYGULAMA KATMANI predikatlarından
 * (`and(eq(userId), inArray(...))`) geldiğinin kanıtıdır. Wave 2 öncesinde
 * `delete(srItems).where(eq(srItems.topicId, topicId))` — `topic_id` GLOBAL
 * katalog kimliği olduğundan — bu koşullarda B'nin satırlarını silerdi.
 */
let dbAvailable = false;
let userA: string;
let userB: string;
let topicId: string;
let subjectId: string;
let h: CronHarness;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
  [{ id: topicId, subjectId }] = await pickTopicFixtures(1);
});

afterAll(async () => {
  if (!dbAvailable) return;
  await Promise.all([
    deleteTestAuthUser(userA).catch(() => {}),
    deleteTestAuthUser(userB).catch(() => {}),
  ]);
  await h.close();
});

afterEach(async () => {
  if (!dbAvailable) return;
  for (const uid of [userA, userB]) {
    await db.delete(srItems).where(eq(srItems.userId, uid));
    await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, uid));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, uid));
    await db.delete(settings).where(eq(settings.userId, uid));
  }
});

function emptyEnvelope() {
  return {
    version: 2,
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
  } as unknown as Parameters<typeof importDataJsonCore>[2];
}

describe("importDataJsonCore — cross-user koruması ELEVATED executor altında", () => {
  it("A için çalışan import, AYNI global topic_id'ye sahip B'nin sr_items satırını silmez", async () => {
    if (!dbAvailable) {
      skipMessage("import ownership — elevated executor");
      return;
    }

    // B'nin verisi: aynı GLOBAL topic üzerinde aktif bir "konu" SR maddesi.
    // (`trg_topic_create_sr` bunu otomatik açar.)
    await db.insert(userTopicProgress).values({ userId: userB, topicId, isCompleted: true });
    const bItemsBefore = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.userId, userB), eq(srItems.topicId, topicId)));
    expect(bItemsBefore.length).toBe(1);

    // A için import — AYNI topicId'yi taşır. YÜKSELTİLMİŞ (service-role)
    // transaction: RLS burada hiçbir şey engellemez.
    const envelope = emptyEnvelope();
    (envelope as { userTopicProgress: unknown[] }).userTopicProgress = [
      { topicId, isCompleted: true, masteryScore: 0, masteryComponents: null },
    ];

    await db.transaction(async (tx) => {
      await importDataJsonCore(tx as unknown as Parameters<typeof importDataJsonCore>[0], userA, envelope, h.token(userA));
    });

    // B'nin satırı DOKUNULMAMIŞ olmalı — bunu sağlayan tek şey uygulama
    // katmanının açık `user_id` predikatıdır.
    const bItemsAfter = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.userId, userB), eq(srItems.topicId, topicId)));
    expect(bItemsAfter.length).toBe(1);
    expect(bItemsAfter[0].id).toBe(bItemsBefore[0].id);
  }, 60_000);

  it("A için çalışan import, B'nin wrong_answers durumunu değiştirmez", async () => {
    if (!dbAvailable) {
      skipMessage("import ownership — wrong_answers batch update");
      return;
    }

    const [bWa] = await db
      .insert(wrongAnswers)
      .values({
        userId: userB,
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "B kaydı",
      })
      .returning({ id: wrongAnswers.id, status: wrongAnswers.status });
    expect(bWa.status).toBe("acik");

    // A'nın import zarfı, B'nin wrong_answer id'sini taşıyor ve onu
    // "cozuldu" yapmaya çalışıyor (batch UPDATE yolunu tetiklemek için
    // srReviews de dolu olmalı).
    const envelope = emptyEnvelope();
    (envelope as { wrongAnswers: unknown[] }).wrongAnswers = [
      { id: bWa.id, status: "cozuldu", consecutiveCorrect: 2 },
    ];
    (envelope as { srReviews: unknown[] }).srReviews = [];

    // wrongAnswers INSERT'i B'nin id'siyle PK çakışması vereceğinden
    // transaction'ın patlaması BEKLENİR — önemli olan B'nin DEĞİŞMEMESİ.
    await db
      .transaction(async (tx) => {
        await importDataJsonCore(tx as unknown as Parameters<typeof importDataJsonCore>[0], userA, envelope, h.token(userA));
      })
      .catch(() => {});

    const [bAfter] = await db
      .select({ status: wrongAnswers.status, cc: wrongAnswers.consecutiveCorrect })
      .from(wrongAnswers)
      .where(eq(wrongAnswers.id, bWa.id));
    expect(bAfter.status).toBe("acik");
    expect(bAfter.cc).toBe(0);
  }, 60_000);
});

describe("importDataJsonCore — sınır kontrolleri çekirdekte de uygulanır", () => {
  it("şemayı atlayan bir çağıran için bile toplam satır tavanı geçerlidir", async () => {
    if (!dbAvailable) {
      skipMessage("import core total-row cap");
      return;
    }
    const envelope = emptyEnvelope();
    // Şema doğrulamasını ATLAYARAK doğrudan çekirdeği çağırıyoruz — çekirdeğin
    // KENDİ savunmasının olduğunu kanıtlar (C-04 §5 ile aynı gerekçe).
    (envelope as { insights: unknown[] }).insights = Array.from({ length: 100_001 }, () => ({}));

    await expect(
      withRlsDb(userA, (tx) => importDataJsonCore(tx, userA, envelope, h.token(userA))),
    ).rejects.toThrow(/İçe aktarım çok büyük/);
  }, 60_000);
});
