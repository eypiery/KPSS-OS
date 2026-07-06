import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, subjects, topics, wrongAnswers } from "@/db/schema";
import { skipMessage, tryConnect } from "./test-db";

/**
 * Implementation Plan S2 / Bölüm 11.3: `trg_wa_create_sr` — `wrong_answers`
 * AFTER INSERT olduğunda otomatik bir "yanlis" SR maddesi açar (step 1,
 * aktif). Yanlış→tekrar zinciri elle kurulmaz.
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
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("trg_wa_create_sr", () => {
  it("wrong_answers INSERT'inde step-1 aktif bir sr_items satırı açar", async () => {
    if (!dbAvailable) {
      skipMessage("trg_wa_create_sr");
      return;
    }

    const [wa] = await db
      .insert(wrongAnswers)
      .values({
        userId,
        subjectId,
        topicId,
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test doğru düşünce",
      })
      .returning({ id: wrongAnswers.id });

    const rows = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, wa.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      refType: "yanlis",
      currentStep: 1,
      status: "aktif",
      topicId: null,
    });
    expect(rows[0].nextReviewDate).not.toBeNull();
  });
});
