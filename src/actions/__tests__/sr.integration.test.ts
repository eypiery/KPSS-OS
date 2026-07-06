import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, srReviews, subjects, topics } from "@/db/schema";
import { submitReviewCore } from "../sr";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S2 (S2-A Entegrasyon): `submitReview` tekrar akışında
 * tek sonucu yazar (`sr_reviews` INSERT + `sr_items.current_step` geçişi —
 * Bölüm 6.7/20). Madde, gerçek `trg_topic_create_sr` trigger'ı üzerinden
 * üretilir (konu tamamlama → aktif "konu" SR maddesi).
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let topicId: string;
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

  await db.update(topics).set({ isCompleted: true }).where(eq(topics.id, topicId));
  const [item] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.topicId, topicId));
  srItemId = item.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srReviews).where(eq(srReviews.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("submitReviewCore", () => {
  it("hatirladim: adımı ilerletir (1→3) ve sr_reviews'a doğru step_before/after yazar", async () => {
    if (!dbAvailable) {
      skipMessage("submitReviewCore hatirladim");
      return;
    }

    const summary = await withRlsDb(userId, (tx) =>
      submitReviewCore(tx, userId, { srItemId, result: "hatirladim" }),
    );
    expect(summary).toEqual({ stepAfter: 3, statusAfter: "aktif" });

    const [item] = await db.select().from(srItems).where(eq(srItems.id, srItemId));
    expect(item.currentStep).toBe(3);
    expect(item.status).toBe("aktif");

    const [review] = await db.select().from(srReviews).where(eq(srReviews.srItemId, srItemId));
    expect(review).toMatchObject({ result: "hatirladim", stepBefore: 1, stepAfter: 3 });
  });

  it("kismen: adımı değiştirmez, lapse_count sabit kalır", async () => {
    if (!dbAvailable) {
      skipMessage("submitReviewCore kismen");
      return;
    }

    await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "kismen" }));

    const [item] = await db.select().from(srItems).where(eq(srItems.id, srItemId));
    expect(item.currentStep).toBe(1);
    expect(item.lapseCount).toBe(0);
    expect(item.status).toBe("aktif");
  });

  it("unuttum: adımı 1'e sıfırlar ve lapse_count'u artırır", async () => {
    if (!dbAvailable) {
      skipMessage("submitReviewCore unuttum");
      return;
    }

    // Önce ilerlet (1→3), sonra unut — sıfırlanmayı gerçekten test eder.
    await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "hatirladim" }));
    await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "unuttum" }));

    const [item] = await db.select().from(srItems).where(eq(srItems.id, srItemId));
    expect(item.currentStep).toBe(1);
    expect(item.lapseCount).toBe(1);
    expect(item.status).toBe("aktif");
  });

  it("adım 30'da hatirladim → status 'kalici' olur ve aktif tekrar kuyruğundan çıkar", async () => {
    if (!dbAvailable) {
      skipMessage("submitReviewCore kalici geçişi");
      return;
    }

    // Merdiveni sonuna kadar ilerlet: 1→3→7→14→30→kalici (5 ardışık hatirladim).
    for (let i = 0; i < 5; i++) {
      await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "hatirladim" }));
    }

    const [item] = await db.select().from(srItems).where(eq(srItems.id, srItemId));
    expect(item.currentStep).toBe(30);
    expect(item.status).toBe("kalici");

    const reviews = await db.select().from(srReviews).where(eq(srReviews.srItemId, srItemId));
    expect(reviews).toHaveLength(5);
  });

  it("aktif olmayan bir maddeye (kalici) tekrar submit edilemez", async () => {
    if (!dbAvailable) {
      skipMessage("submitReviewCore kalici sonrası hata");
      return;
    }

    for (let i = 0; i < 5; i++) {
      await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "hatirladim" }));
    }

    await expect(
      withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId, result: "hatirladim" })),
    ).rejects.toThrow();
  });
});
