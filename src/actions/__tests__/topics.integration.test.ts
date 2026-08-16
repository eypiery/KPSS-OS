import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, userTopicProgress } from "@/db/schema";
import { setTopicCompletedCore } from "@/application/topics";
import { pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S3 (Entegrasyon): `setTopicCompleted` → gerçek
 * `trg_topic_create_sr` trigger'ı üzerinden bir "konu" SR maddesi açar;
 * ikinci çağrıda (zaten tamamlanmış konu) yinelenmez (idempotent).
 *
 * P1-B: `setTopicCompletedCore` artık global `topics`'i değil, kullanıcının
 * kendi `user_topic_progress` satırını upsert eder (application/topics.ts).
 * İlk çağrı satırı olmayan bir konu için doğrudan `is_completed=true` ile
 * INSERT eder (lazy-create) — trigger'ın `after insert or update`
 * olmasının kritik olduğu tam senaryo (migration 0018 yorumu).
 */
const userId = randomUUID();
let dbAvailable = false;
let topicId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

  [{ id: topicId }] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
});

describe("setTopicCompletedCore", () => {
  it("konuyu tamamlar (lazy-create INSERT) ve trg_topic_create_sr ile aktif bir sr_items maddesi açar", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    const [progress] = await db
      .select({ isCompleted: userTopicProgress.isCompleted })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)));
    expect(progress.isCompleted).toBe(true);

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const srRows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));
    expect(srRows).toHaveLength(1);
    expect(srRows[0]).toMatchObject({ refType: "konu", currentStep: 1, status: "aktif" });
  });

  it("zaten tamamlanmış bir konuyu tekrar işaretlemek yinelenmiş sr_items üretmez", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore idempotency");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const srRows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));
    expect(srRows).toHaveLength(1);
  });

  it("var olmayan bir konu için hata fırlatır", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore not found");
      return;
    }

    await expect(
      withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, randomUUID())),
    ).rejects.toThrow();
  });
});
