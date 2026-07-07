import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, subjects, topics } from "@/db/schema";
import { setTopicCompletedCore } from "../topics";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S3 (Entegrasyon): `setTopicCompleted` → gerçek
 * `trg_topic_create_sr` trigger'ı (S2-A) üzerinden bir "konu" SR maddesi
 * açar; ikinci çağrıda (zaten tamamlanmış konu) yinelenmez (idempotent).
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let topicId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

  const [subject] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Test Ders ${randomUUID()}`,
      category: "gy",
      examQuestionCount: 30,
      color: "blue",
      sortOrder: 1,
    })
    .returning({ id: subjects.id });
  subjectId = subject.id;

  const [topic] = await db
    .insert(topics)
    .values({ userId, subjectId, name: `Test Konu ${randomUUID()}`, sortOrder: 1 })
    .returning({ id: topics.id });
  topicId = topic.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("setTopicCompletedCore", () => {
  it("konuyu tamamlar ve trg_topic_create_sr ile aktif bir sr_items maddesi açar", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    const [topic] = await db.select({ isCompleted: topics.isCompleted }).from(topics).where(eq(topics.id, topicId));
    expect(topic.isCompleted).toBe(true);

    const srRows = await db.select().from(srItems).where(eq(srItems.topicId, topicId));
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

    const srRows = await db.select().from(srItems).where(eq(srItems.topicId, topicId));
    expect(srRows).toHaveLength(1);
  });

  it("var olmayan/başkasına ait bir konu için hata fırlatır", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore not found");
      return;
    }

    await expect(
      withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, randomUUID())),
    ).rejects.toThrow();
  });
});
