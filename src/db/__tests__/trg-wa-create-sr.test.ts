import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, wrongAnswers } from "@/db/schema/legacy";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "./test-db";

/**
 * Implementation Plan S2 / Bölüm 11.3: `trg_wa_create_sr` — `wrong_answers`
 * AFTER INSERT olduğunda otomatik bir "yanlis" SR maddesi açar (step 1,
 * aktif). Yanlış→tekrar zinciri elle kurulmaz.
 */
let userId: string;
let dbAvailable = false;
let subjectId: string;
let topicId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  [{ id: topicId, subjectId }] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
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
