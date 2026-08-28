import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { programDays, settings, studySessions, subjects, tasks, topics, userTopicProgress } from "@/db/schema/legacy";
import { deleteAccountCore } from "@/application/account";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";

/**
 * Phase 1 Exit Gate #1 — hesap silme akışı. Bu dosya `deleteTestAuthUser()`
 * (test fixture helper'ı) DEĞİL, GERÇEK üretim mekaniğini
 * (`application/account.ts`'in `deleteAccountCore`) çağırır — amaç, gerçek
 * `deleteAccount` Server Action'ının kullandığı AYNI kod yolunu sınamak.
 *
 * `deleteAccount()`'un kendisi (cookie'den kullanıcı çözen `"use server"`
 * adaptör kabuğu) burada DOĞRUDAN çağrılmaz: `getAuthenticatedUser()` →
 * `createSupabaseServerClient()` → `next/headers` `cookies()` gerçek bir
 * Next.js istek bağlamı gerektirir, Vitest'te yoktur — bu repodaki HİÇBİR
 * action testi bu kabuğu doğrudan çağırmaz (bkz. `auth/confirm/route.ts`'in
 * aynı sınırlamayı belgeleyen kendi yorumu, `middleware.test.ts`'in "proje
 * genelinde vi.mock kullanılmıyor" notu). Bu yüzden zorunlu ayrım —
 * `deleteAccountCore(userId)` cookies()'e bağımlı DEĞİL, tam olarak
 * `deleteAccount()`'un çağırdığı gerçek silme mekaniğidir — burada test
 * edilir. Kapsanmayan tek şey: "oturumdan doğru userId çözme" adımının
 * kendisi; bu, TypeScript'in `deleteAccount()` imzasının SIFIR parametre
 * alması (client'tan hiçbir zaman id kabul edilemez — derleme zamanı
 * garantisi) ve her çağrı öncesi `getAuthenticatedUserId()`'nin throw
 * ettiği (kod incelemesiyle doğrulanabilir, projedeki DİĞER 8+ action
 * dosyasıyla birebir aynı, zaten kabul edilmiş desen) ile güvence altına
 * alınıyor.
 */
let dbAvailable = false;

describe("deleteAccountCore — gerçek üretim silme mekaniği", () => {
  let userA: string;
  let userB: string;
  let topic: TopicFixture;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userA = await createTestAuthUser();
    userB = await createTestAuthUser();
    [topic] = await pickTopicFixtures(1);
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    // userA zaten deleteAccountCore ile silindi (cascade tüm verisini de
    // götürdü) — yalnızca userB'nin (etkilenmemesi beklenen) verisini temizle.
    await db.delete(studySessions).where(eq(studySessions.userId, userB));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userB));
    await db.delete(tasks).where(eq(tasks.userId, userB));
    await db.delete(programDays).where(eq(programDays.userId, userB));
    await db.delete(settings).where(eq(settings.userId, userB));
    await deleteTestAuthUser(userB).catch(() => {});
  });

  it("başarılı silme: auth user gider, A'nın sahipli verisi gider, B ve global katalog etkilenmez", async () => {
    if (!dbAvailable) return skipMessage("deleteAccountCore — full graph");

    await db.insert(settings).values({ userId: userA, targetNetTotal: "90.00", targetNets: {} });
    const [dayA] = await db
      .insert(programDays)
      .values({ userId: userA, date: "2032-06-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    const [taskA] = await db
      .insert(tasks)
      .values({ userId: userA, programDayId: dayA.id, type: "soru_cozumu", title: "A task", targetQuestions: 10, sortOrder: 1 })
      .returning({ id: tasks.id });
    await db.insert(studySessions).values({
      userId: userA,
      subjectId: topic.subjectId,
      topicId: topic.id,
      taskId: taskA.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });
    // P1-G Exit Gate #2 — yukarıdaki studySessions INSERT'i artık (0028'in
    // invalidation trigger'ı sayesinde) bu (user,topic) için zaten bir
    // user_topic_progress stub satırı yaratmış olabilir; düz insert yerine
    // upsert.
    await db
      .insert(userTopicProgress)
      .values({ userId: userA, topicId: topic.id, isCompleted: true, masteryScore: 50 })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: { isCompleted: true, masteryScore: 50 },
      });

    await db.insert(settings).values({ userId: userB, targetNetTotal: "80.00", targetNets: {} });
    const [dayB] = await db
      .insert(programDays)
      .values({ userId: userB, date: "2032-06-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    await db.insert(tasks).values({ userId: userB, programDayId: dayB.id, type: "tekrar", title: "B task", sortOrder: 1 });

    const subjectsBefore = (await db.select().from(subjects)).length;
    const topicsBefore = (await db.select().from(topics)).length;

    // GERÇEK üretim mekaniği — deleteTestAuthUser() DEĞİL.
    await deleteAccountCore(userA);

    const authRows = await db.execute<{ id: string }>(sql`select id from auth.users where id = ${userA}::uuid`);
    expect(authRows).toHaveLength(0);

    expect(await db.select().from(settings).where(eq(settings.userId, userA))).toHaveLength(0);
    expect(await db.select().from(programDays).where(eq(programDays.userId, userA))).toHaveLength(0);
    expect(await db.select().from(tasks).where(eq(tasks.userId, userA))).toHaveLength(0);
    expect(await db.select().from(studySessions).where(eq(studySessions.userId, userA))).toHaveLength(0);
    expect(await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userA))).toHaveLength(0);

    expect(await db.select().from(settings).where(eq(settings.userId, userB))).toHaveLength(1);
    expect(await db.select().from(programDays).where(eq(programDays.userId, userB))).toHaveLength(1);
    expect(await db.select().from(tasks).where(eq(tasks.userId, userB))).toHaveLength(1);

    expect((await db.select().from(subjects)).length).toBe(subjectsBefore);
    expect((await db.select().from(topics)).length).toBe(topicsBefore);
  }, 30_000);

  it("başarısız silme: var olmayan bir userId → throw eder (crash etmez), jenerik mesaj döner", async () => {
    if (!dbAvailable) return skipMessage("deleteAccountCore — failure path");
    await expect(deleteAccountCore(randomUUID())).rejects.toThrow("Hesap silinemedi. Lütfen tekrar deneyin.");
  });

  it("çift-çağrı (double submit): ilk çağrı başarılı olduktan sonra AYNI userId için ikinci çağrı güvenli biçimde reddedilir, crash etmez", async () => {
    if (!dbAvailable) return skipMessage("deleteAccountCore — double submit");
    // Bu testin kendi izole kullanıcısı — üstteki `userA`'nın zaten silinmiş
    // olması durumuna bağımlı olmamak için ayrı, tek kullanımlık bir kimlik.
    const disposableId = await createTestAuthUser();
    await deleteAccountCore(disposableId); // ilk çağrı — başarılı
    await expect(deleteAccountCore(disposableId)).rejects.toThrow(); // ikinci — güvenli reddedilir
  });
});
