import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, subjects, topics, wrongAnswers } from "@/db/schema";
import {
  createWrongAnswerCore,
  deleteWrongAnswerCore,
  updateWrongAnswerCore,
} from "../wrong-answers";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S2 (S2-B Entegrasyon): `wrong_answers` CRUD +
 * `trg_wa_create_sr` entegrasyonu; düzenleme trigger-yönetimli alanları
 * (status/consecutive_correct) değiştirmez (RT2-10); silme, `sr_items`
 * FK'sini (on delete cascade yok — Bölüm 10.8) önce temizleyip sonra
 * kayıt siler (RT2-04).
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let topicId: string;
let otherTopicId: string;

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

  const [otherTopic] = await db
    .insert(topics)
    .values({ userId, subjectId, name: `Test Konu 2 ${randomUUID()}`, sortOrder: 2 })
    .returning({ id: topics.id });
  otherTopicId = otherTopic.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("createWrongAnswerCore", () => {
  it("kayıt oluşturur ve trg_wa_create_sr ile otomatik aktif bir sr_items maddesi açar", async () => {
    if (!dbAvailable) {
      skipMessage("createWrongAnswerCore + trg_wa_create_sr");
      return;
    }

    const result = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test doğru düşünce",
        tags: [],
      }),
    );

    const [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, result.id));
    expect(wa.status).toBe("acik");
    expect(wa.consecutiveCorrect).toBe(0);
    expect(wa.photoPath).toBeNull();

    const srRows = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, result.id));
    expect(srRows).toHaveLength(1);
    expect(srRows[0]).toMatchObject({ refType: "yanlis", currentStep: 1, status: "aktif" });
  });
});

describe("updateWrongAnswerCore", () => {
  it("kullanıcı alanlarını günceller, status/consecutive_correct'e dokunmaz", async () => {
    if (!dbAvailable) {
      skipMessage("updateWrongAnswerCore");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "kolay",
        mistakeReason: "bilgi_eksigi",
        correctReasoning: "İlk düşünce",
        tags: ["a"],
      }),
    );

    // Trigger-yönetimli alanları elle değiştir — update sonrası bozulmamalı.
    await db.update(wrongAnswers).set({ status: "cozuldu", consecutiveCorrect: 2 }).where(eq(wrongAnswers.id, created.id));

    await withRlsDb(userId, (tx) =>
      updateWrongAnswerCore(tx, userId, {
        id: created.id,
        subjectId,
        topicId: otherTopicId,
        difficulty: "zor",
        mistakeReason: "sure_baskisi",
        correctReasoning: "Düzeltilmiş düşünce",
        tags: ["b", "c"],
      }),
    );

    const [wa] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, created.id));
    expect(wa.topicId).toBe(otherTopicId);
    expect(wa.difficulty).toBe("zor");
    expect(wa.mistakeReason).toBe("sure_baskisi");
    expect(wa.correctReasoning).toBe("Düzeltilmiş düşünce");
    expect(wa.tags).toEqual(["b", "c"]);
    // Trigger-yönetimli alanlar update'ten etkilenmemeli.
    expect(wa.status).toBe("cozuldu");
    expect(wa.consecutiveCorrect).toBe(2);
  });

  it("var olmayan/başkasına ait bir kayıt için hata fırlatır", async () => {
    if (!dbAvailable) {
      skipMessage("updateWrongAnswerCore not found");
      return;
    }

    await expect(
      withRlsDb(userId, (tx) =>
        updateWrongAnswerCore(tx, userId, {
          id: randomUUID(),
          subjectId,
          topicId,
          difficulty: "orta",
          mistakeReason: "dikkat_hatasi",
          correctReasoning: "x",
          tags: [],
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("deleteWrongAnswerCore", () => {
  it("bağlı sr_items'ı önce siler, ardından kaydı FK hatasız siler", async () => {
    if (!dbAvailable) {
      skipMessage("deleteWrongAnswerCore");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "islem_hatasi",
        correctReasoning: "Silinecek",
        tags: [],
      }),
    );

    const beforeSr = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, created.id));
    expect(beforeSr).toHaveLength(1);

    await withRlsDb(userId, (tx) => deleteWrongAnswerCore(tx, userId, created.id));

    const afterWa = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, created.id));
    expect(afterWa).toHaveLength(0);
    const afterSr = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, created.id));
    expect(afterSr).toHaveLength(0);
  });
});
