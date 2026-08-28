import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, userTopicProgress } from "@/db/schema/legacy";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "./test-db";

/**
 * P1-B — `trg_topic_create_sr` artık global `topics` değil, kullanıcıya
 * özel `user_topic_progress` üzerinde çalışır (migration 0018,
 * Phase1_Multiuser_Migration_Plan.md §6, Bölüm 5 F11). Invariant korunur:
 * `is_completed` false→true geçişi SR maddesi açar (step 1, aktif); aynı
 * (user, topic) için zaten aktif madde varsa yinelenmez; başka kullanıcının
 * SR'ını etkilemez; global `topics` satırına dokunmaz.
 */
let userId: string;
let otherUserId: string;
let dbAvailable = false;
let topic: TopicFixture;
let lazyTopic: TopicFixture;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
  otherUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
  await deleteTestAuthUser(otherUserId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  [topic, lazyTopic] = await pickTopicFixtures(2);

  await db.insert(userTopicProgress).values({ userId, topicId: topic.id });
  await db.insert(userTopicProgress).values({ userId: otherUserId, topicId: topic.id });
  // `lazyTopic` için BİLEREK hiçbir user_topic_progress satırı önceden
  // oluşturulmaz — Phase1 plan §14 "lazy create" kararının gerçek üretim
  // yolunu yansıtır (bkz. aşağıdaki "ilk tamamlama" testi).
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, otherUserId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, otherUserId));
});

async function srItemsFor(uid: string, topicId: string) {
  return db.select().from(srItems).where(and(eq(srItems.userId, uid), eq(srItems.topicId, topicId)));
}

describe("trg_topic_create_sr (user_topic_progress üzerinde)", () => {
  it("is_completed false→true olduğunda step-1 aktif bir sr_items satırı açar", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — konu tamamlama");
      return;
    }

    await db
      .update(userTopicProgress)
      .set({ isCompleted: true })
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));

    const rows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.topicId, topic.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      refType: "konu",
      currentStep: 1,
      status: "aktif",
      wrongAnswerId: null,
    });
    expect(rows[0].nextReviewDate).not.toBeNull();
  });

  it("konu tekrar false→true yapılırsa yinelenmiş satır açmaz (idempotent)", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — idempotency");
      return;
    }

    const where = and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id));
    await db.update(userTopicProgress).set({ isCompleted: true }).where(where);
    await db.update(userTopicProgress).set({ isCompleted: false }).where(where);
    await db.update(userTopicProgress).set({ isCompleted: true }).where(where);

    const rows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.topicId, topic.id)));
    expect(rows).toHaveLength(1);
  });

  it("is_completed dışındaki bir kolon güncellenirse tetiklenmez", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — ilgisiz kolon güncellemesi");
      return;
    }

    await db
      .update(userTopicProgress)
      .set({ masteryScore: 42 })
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));

    const rows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.topicId, topic.id)));
    expect(rows).toHaveLength(0);
  });

  it("P1-B §5/§12 — kullanıcı A'nın tamamlaması yalnızca A için SR açar, B'yi etkilemez", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — cross-user izolasyon");
      return;
    }

    await db
      .update(userTopicProgress)
      .set({ isCompleted: true })
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));

    const aItems = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.topicId, topic.id)));
    const bItems = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, otherUserId), eq(srItems.topicId, topic.id)));

    expect(aItems).toHaveLength(1);
    expect(bItems).toHaveLength(0);
  });

  it("P1-B §12 — aynı global topic için A ve B ayrı ayrı tamamlarsa, ikisi de kendi SR maddesini alır", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — A ve B ayrı SR");
      return;
    }

    await db
      .update(userTopicProgress)
      .set({ isCompleted: true })
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    await db
      .update(userTopicProgress)
      .set({ isCompleted: true })
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topic.id)));

    const aItems = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.topicId, topic.id)));
    const bItems = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.userId, otherUserId), eq(srItems.topicId, topic.id)));

    expect(aItems).toHaveLength(1);
    expect(bItems).toHaveLength(1);
    expect(aItems[0].id).not.toBe(bItems[0].id);
  });

  it("P1-B kritik fark (0005'ten): önceden satırı olmayan bir konu doğrudan is_completed=true ile INSERT edilirse yine SR açar (lazy-create yolu)", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — lazy-create INSERT yolu");
      return;
    }

    // `setTopicCompletedCore`'un gerçek üretim yolu (application/topics.ts):
    // önceden satır olmayan bir konu için `onConflictDoUpdate` bir INSERT'e
    // düşer, `is_completed` doğrudan `true` ile eklenir — bu bir UPDATE
    // DEĞİLDİR. Trigger `after insert or update` olarak tanımlanmazsa bu
    // senaryoda SR maddesi hiç açılmaz (P1-B'de bulunan kritik regresyon).
    await db.insert(userTopicProgress).values({ userId, topicId: lazyTopic.id, isCompleted: true });

    const rows = await srItemsFor(userId, lazyTopic.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ refType: "konu", currentStep: 1, status: "aktif" });
  });

  it("lazy-create yolunda is_completed=false ile INSERT edilirse SR açmaz", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — lazy-create INSERT, tamamlanmamış");
      return;
    }

    await db.insert(userTopicProgress).values({ userId, topicId: lazyTopic.id, isCompleted: false });

    const rows = await srItemsFor(userId, lazyTopic.id);
    expect(rows).toHaveLength(0);
  });
});
