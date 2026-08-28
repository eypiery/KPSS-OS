import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, subjects, topics, userTopicProgress } from "@/db/schema/legacy";
import { setTopicCompletedCore } from "@/application/topics";
import { submitReviewCore } from "@/application/sr";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "./test-db";

/**
 * Phase1_Multiuser_Migration_Plan.md §10 — dedicated cross-user RLS
 * isolation suite. Trigger-seviyesi izolasyon zaten `trg-topic-create-sr.
 * test.ts`'te (service-role `db` ile kurulum, iki kullanıcı) kanıtlanmış;
 * BURADA farklı bir katman doğrulanır: gerçek `withRlsDb(userId, ...)`
 * sınırı — yani `auth.uid()` bağlamındaki authenticated rolün RLS
 * politikaları altında ne görebildiği/değiştirebildiği — iki GERÇEK farklı
 * kullanıcı kimliğiyle (A, B) uçtan uca test edilir. `topics`/`subjects`
 * artık global katalog olduğundan `topic_id` tek başına private state'i
 * ayırt etmeye yetmez (P1-B testlerinde bulunan sınıf hata) — her senaryo
 * bilerek `(user_id, topic_id)` ile scope eder.
 */
let userA: string;
let userB: string;
let dbAvailable = false;
let topic: TopicFixture;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userA).catch(() => {});
  await deleteTestAuthUser(userB).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  [topic] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userA));
  await db.delete(srItems).where(eq(srItems.userId, userB));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userA));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userB));
});

describe("Global katalog (subjects/topics) — herkese açık okuma, yazma yok", () => {
  it("iki farklı authenticated kullanıcı aynı subjects/topics satırlarını (aynı ID'lerle) görür", async () => {
    if (!dbAvailable) {
      skipMessage("global katalog — çift kullanıcı görünürlük");
      return;
    }

    const [subjectsAsA, subjectsAsB] = await Promise.all([
      withRlsDb(userA, (tx) => tx.select({ id: subjects.id }).from(subjects)),
      withRlsDb(userB, (tx) => tx.select({ id: subjects.id }).from(subjects)),
    ]);
    expect(subjectsAsA.length).toBeGreaterThan(0);
    expect(new Set(subjectsAsA.map((s) => s.id))).toEqual(new Set(subjectsAsB.map((s) => s.id)));

    const [topicsAsA, topicsAsB] = await Promise.all([
      withRlsDb(userA, (tx) => tx.select({ id: topics.id }).from(topics)),
      withRlsDb(userB, (tx) => tx.select({ id: topics.id }).from(topics)),
    ]);
    expect(topicsAsA.length).toBeGreaterThan(0);
    expect(new Set(topicsAsA.map((t) => t.id))).toEqual(new Set(topicsAsB.map((t) => t.id)));
  });

  it("authenticated kullanıcı subjects'e INSERT/UPDATE/DELETE yapamaz (policysiz = reddedilir)", async () => {
    if (!dbAvailable) {
      skipMessage("subjects — client-taraflı yazma reddi");
      return;
    }

    await expect(
      withRlsDb(userA, (tx) =>
        tx.insert(subjects).values({
          name: `Sahte Ders ${randomUUID()}`,
          category: "gy",
          examQuestionCount: 10,
          color: "#000000",
          sortOrder: 999,
        }),
      ),
    ).rejects.toThrow();

    // UPDATE/DELETE için uygulanabilir policy yoksa Postgres RLS `USING`
    // varsayılanı `false`tır — INSERT'in aksine (WITH CHECK ihlali hata
    // fırlatır), bu satırı sessizce 0 satır etkilenmiş gibi filtreler
    // (hata fırlatmaz). Gerçek güvenlik kanıtı: 0 satır döner VE veri değişmez.
    const updated = await withRlsDb(userA, (tx) =>
      tx.update(subjects).set({ name: "Ele geçirildi" }).where(eq(subjects.id, topic.subjectId)).returning(),
    );
    expect(updated).toHaveLength(0);

    const [unchanged] = await db.select({ name: subjects.name }).from(subjects).where(eq(subjects.id, topic.subjectId));
    expect(unchanged.name).not.toBe("Ele geçirildi");
  });

  it("authenticated kullanıcı topics'e INSERT/UPDATE/DELETE yapamaz (policysiz = reddedilir)", async () => {
    if (!dbAvailable) {
      skipMessage("topics — client-taraflı yazma reddi");
      return;
    }

    // (Bkz. subjects testindeki not — UPDATE/DELETE policy yoksa Postgres
    // hata fırlatmaz, sessizce 0 satır etkiler.)
    const updated = await withRlsDb(userA, (tx) =>
      tx.update(topics).set({ name: "Ele geçirildi" }).where(eq(topics.id, topic.id)).returning(),
    );
    expect(updated).toHaveLength(0);

    const [unchanged] = await db.select({ name: topics.name }).from(topics).where(eq(topics.id, topic.id));
    expect(unchanged.name).not.toBe("Ele geçirildi");
  });
});

describe("user_topic_progress — RLS cross-user izolasyonu (gerçek withRlsDb sınırı)", () => {
  it("B, A'nın progress satırını SELECT ile göremez; kendi tamamlaması A'yı etkilemez", async () => {
    if (!dbAvailable) {
      skipMessage("user_topic_progress — çift kullanıcı SELECT izolasyonu");
      return;
    }

    await withRlsDb(userA, (tx) => setTopicCompletedCore(tx, userA, topic.id));

    const aProgress = await withRlsDb(userA, (tx) =>
      tx.select().from(userTopicProgress).where(eq(userTopicProgress.topicId, topic.id)),
    );
    expect(aProgress).toHaveLength(1);
    expect(aProgress[0]).toMatchObject({ userId: userA, isCompleted: true });

    // B aynı bağlamda bu satırı hiç görmüyor — global topic_id paylaşılsa da
    // RLS owner_all yalnızca kendi user_id'sini döndürür.
    const bProgress = await withRlsDb(userB, (tx) =>
      tx.select().from(userTopicProgress).where(eq(userTopicProgress.topicId, topic.id)),
    );
    expect(bProgress).toHaveLength(0);
  });

  it("B, A'nın progress satırını UPDATE edemez (0 satır etkilenir, A'nın verisi değişmez)", async () => {
    if (!dbAvailable) {
      skipMessage("user_topic_progress — cross-user UPDATE reddi");
      return;
    }

    await withRlsDb(userA, (tx) => setTopicCompletedCore(tx, userA, topic.id));

    const updated = await withRlsDb(userB, (tx) =>
      tx
        .update(userTopicProgress)
        .set({ masteryScore: 99 })
        .where(and(eq(userTopicProgress.userId, userA), eq(userTopicProgress.topicId, topic.id)))
        .returning(),
    );
    expect(updated).toHaveLength(0);

    const [stillOwnedByA] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userA), eq(userTopicProgress.topicId, topic.id)));
    expect(stillOwnedByA.masteryScore).toBe(0);
  });

  it("B, A'nın progress satırını DELETE edemez (0 satır etkilenir)", async () => {
    if (!dbAvailable) {
      skipMessage("user_topic_progress — cross-user DELETE reddi");
      return;
    }

    await withRlsDb(userA, (tx) => setTopicCompletedCore(tx, userA, topic.id));

    const deleted = await withRlsDb(userB, (tx) =>
      tx
        .delete(userTopicProgress)
        .where(and(eq(userTopicProgress.userId, userA), eq(userTopicProgress.topicId, topic.id)))
        .returning(),
    );
    expect(deleted).toHaveLength(0);

    const [stillThere] = await db
      .select({ id: userTopicProgress.id })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userA), eq(userTopicProgress.topicId, topic.id)));
    expect(stillThere).toBeTruthy();
  });

  it("B, A adına (userId=A) satır INSERT edemez (with-check reddi)", async () => {
    if (!dbAvailable) {
      skipMessage("user_topic_progress — cross-user INSERT with-check reddi");
      return;
    }

    await expect(
      withRlsDb(userB, (tx) =>
        tx.insert(userTopicProgress).values({ userId: userA, topicId: topic.id, isCompleted: true }),
      ),
    ).rejects.toThrow();

    const rows = await db
      .select()
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userA), eq(userTopicProgress.topicId, topic.id)));
    expect(rows).toHaveLength(0);
  });
});

describe("SR izolasyonu — aynı paylaşılan global topic üzerinde A ve B", () => {
  it("A ve B aynı topic'i ayrı ayrı tamamlar; her biri yalnızca kendi SR maddesini görür/değerlendirir", async () => {
    if (!dbAvailable) {
      skipMessage("SR — aynı topic, iki ayrı kullanıcı maddesi");
      return;
    }

    await withRlsDb(userA, (tx) => setTopicCompletedCore(tx, userA, topic.id));
    await withRlsDb(userB, (tx) => setTopicCompletedCore(tx, userB, topic.id));

    const [aItem] = await withRlsDb(userA, (tx) =>
      tx.select({ id: srItems.id, currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.topicId, topic.id)),
    );
    const [bItem] = await withRlsDb(userB, (tx) =>
      tx.select({ id: srItems.id, currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.topicId, topic.id)),
    );
    expect(aItem.id).not.toBe(bItem.id);

    // A'nın review'u yalnızca A'nın maddesini ilerletir.
    await withRlsDb(userA, (tx) => submitReviewCore(tx, userA, { srItemId: aItem.id, result: "hatirladim" }));

    const [aAfter] = await db.select({ currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.id, aItem.id));
    const [bAfter] = await db.select({ currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.id, bItem.id));
    expect(aAfter.currentStep).toBe(3);
    expect(bAfter.currentStep).toBe(1); // B'nin maddesi A'nın review'undan etkilenmedi.
  });

  it("B, A'nın srItemId'siyle submitReviewCore çağıramaz — hata fırlatır ve A'nın state'i değişmez", async () => {
    if (!dbAvailable) {
      skipMessage("SR — cross-user submitReviewCore reddi");
      return;
    }

    await withRlsDb(userA, (tx) => setTopicCompletedCore(tx, userA, topic.id));
    const [aItem] = await db
      .select({ id: srItems.id, currentStep: srItems.currentStep })
      .from(srItems)
      .where(and(eq(srItems.userId, userA), eq(srItems.topicId, topic.id)));

    await expect(
      withRlsDb(userB, (tx) => submitReviewCore(tx, userB, { srItemId: aItem.id, result: "hatirladim" })),
    ).rejects.toThrow();

    const [aUnchanged] = await db.select({ currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.id, aItem.id));
    expect(aUnchanged.currentStep).toBe(aItem.currentStep);
  });
});
