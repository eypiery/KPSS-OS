import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, srReviews, subjects, topics, wrongAnswers } from "@/db/schema";
import { skipMessage, tryConnect } from "./test-db";

/**
 * Implementation Plan S2 / Bölüm 11.3, RT2-10: `trg_wa_resolve` —
 * `sr_reviews` AFTER INSERT, `ref_type='yanlis'` ise wrong_answers'ın
 * çözülme durumunu günceller. Ardışık 2 "hatırladım" → `cozuldu`;
 * `kısmen`/`unuttum` sayacı sıfırlar (gerçek ardışıklık — hatırladım→
 * kısmen→hatırladım yanlışlıkla çözüldü saymaz); `unuttum` ayrıca
 * wa'yı `acik`'a döndürür (zaten `cozuldu` olsa bile).
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let topicId: string;
let wrongAnswerId: string;
let srItemId: string;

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
  wrongAnswerId = wa.id;

  const [item] = await db
    .select({ id: srItems.id })
    .from(srItems)
    .where(eq(srItems.wrongAnswerId, wrongAnswerId));
  srItemId = item.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srReviews).where(eq(srReviews.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

async function insertReview(result: "unuttum" | "kismen" | "hatirladim") {
  await db.insert(srReviews).values({
    userId,
    srItemId,
    result,
    stepBefore: 1,
    stepAfter: 1,
  });
}

describe("trg_wa_resolve", () => {
  it("ardışık 2 hatırladım wa'yı cozuldu yapar", async () => {
    if (!dbAvailable) {
      skipMessage("trg_wa_resolve — ardışık 2 hatırladım");
      return;
    }

    await insertReview("hatirladim");
    let [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.consecutiveCorrect).toBe(1);
    expect(wa.status).toBe("acik");

    await insertReview("hatirladim");
    [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.consecutiveCorrect).toBe(2);
    expect(wa.status).toBe("cozuldu");
  });

  it("hatırladım→kısmen→hatırladım çözüldü saymaz (gerçek ardışıklık — RT2-10)", async () => {
    if (!dbAvailable) {
      skipMessage("trg_wa_resolve — kısmen sıfırlama");
      return;
    }

    await insertReview("hatirladim");
    await insertReview("kismen");
    let [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.consecutiveCorrect).toBe(0);
    expect(wa.status).toBe("acik");

    await insertReview("hatirladim");
    [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.consecutiveCorrect).toBe(1);
    expect(wa.status).toBe("acik");
  });

  it("unuttum sayacı sıfırlar ve cozuldu olsa bile acik'a döndürür", async () => {
    if (!dbAvailable) {
      skipMessage("trg_wa_resolve — unuttum yeniden açma");
      return;
    }

    await insertReview("hatirladim");
    await insertReview("hatirladim");
    let [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.status).toBe("cozuldu");

    await insertReview("unuttum");
    [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(wa.consecutiveCorrect).toBe(0);
    expect(wa.status).toBe("acik");
  });
});
