import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, subjects, topics } from "@/db/schema";
import { skipMessage, tryConnect } from "./test-db";

/**
 * Implementation Plan S2 / Bölüm 11.3, RT2-09: `trg_topic_create_sr` —
 * `topics.is_completed` false→true olduğunda otomatik bir "konu" SR maddesi
 * açar (step 1, aktif); aynı konu için zaten aktif madde varsa yinelenmez
 * (idempotent — Bölüm 10.8 Kısıt 2).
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

describe("trg_topic_create_sr", () => {
  it("is_completed false→true olduğunda step-1 aktif bir sr_items satırı açar", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — konu tamamlama");
      return;
    }

    await db.update(topics).set({ isCompleted: true }).where(eq(topics.id, topicId));

    const rows = await db.select().from(srItems).where(eq(srItems.topicId, topicId));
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

    await db.update(topics).set({ isCompleted: true }).where(eq(topics.id, topicId));
    await db.update(topics).set({ isCompleted: false }).where(eq(topics.id, topicId));
    await db.update(topics).set({ isCompleted: true }).where(eq(topics.id, topicId));

    const rows = await db.select().from(srItems).where(eq(srItems.topicId, topicId));
    expect(rows).toHaveLength(1);
  });

  it("is_completed dışındaki bir kolon güncellenirse tetiklenmez", async () => {
    if (!dbAvailable) {
      skipMessage("trg_topic_create_sr — ilgisiz kolon güncellemesi");
      return;
    }

    await db.update(topics).set({ sortOrder: 2 }).where(eq(topics.id, topicId));

    const rows = await db.select().from(srItems).where(eq(srItems.topicId, topicId));
    expect(rows).toHaveLength(0);
  });
});
