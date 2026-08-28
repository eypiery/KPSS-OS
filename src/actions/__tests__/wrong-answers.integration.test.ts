import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, wrongAnswers } from "@/db/schema/legacy";
import {
  createWrongAnswerCore,
  deleteWrongAnswerCore,
  updateWrongAnswerCore,
} from "@/application/wrong-answers";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S2 (S2-B Entegrasyon): `wrong_answers` CRUD +
 * `trg_wa_create_sr` entegrasyonu; düzenleme trigger-yönetimli alanları
 * (status/consecutive_correct) değiştirmez (RT2-10); silme, `sr_items`
 * FK'sini (on delete cascade yok — Bölüm 10.8) önce temizleyip sonra
 * kayıt siler (RT2-04).
 */
let userId: string;
// `otherUserId` hiçbir tabloya yazılmaz — yalnızca RLS-actor olarak
// (reddedilmesi beklenen update/delete/select denemelerinde) kullanılır;
// gerçek auth.users satırı gerekmez.
const otherUserId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let topicId: string;
let otherTopicId: string;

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

  const [first, second] = await pickTopicFixtures(2);
  subjectId = first.subjectId;
  topicId = first.id;
  otherTopicId = second.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, otherUserId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, otherUserId));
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

describe("cross-user izolasyon — Phase1_Multiuser_Migration_Plan.md §10", () => {
  it("B, A'nın yanlış kaydını güncelleyemez (RLS + userId filtresi çift savunma); A'nın verisi değişmez", async () => {
    if (!dbAvailable) {
      skipMessage("wrong_answers — cross-user update reddi");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "A'nın orijinal düşüncesi",
        tags: [],
      }),
    );

    await expect(
      withRlsDb(otherUserId, (tx) =>
        updateWrongAnswerCore(tx, otherUserId, {
          id: created.id,
          subjectId,
          topicId: otherTopicId,
          difficulty: "zor",
          mistakeReason: "sure_baskisi",
          correctReasoning: "Ele geçirildi",
          tags: [],
        }),
      ),
    ).rejects.toThrow();

    const [unchanged] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, created.id));
    expect(unchanged.correctReasoning).toBe("A'nın orijinal düşüncesi");
    expect(unchanged.topicId).toBe(topicId);
  });

  it("B, A'nın yanlış kaydını silemez; kayıt ve bağlı sr_items A için yerinde kalır", async () => {
    if (!dbAvailable) {
      skipMessage("wrong_answers — cross-user delete reddi");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "kolay",
        mistakeReason: "bilgi_eksigi",
        correctReasoning: "Silinmemeli",
        tags: [],
      }),
    );

    await expect(withRlsDb(otherUserId, (tx) => deleteWrongAnswerCore(tx, otherUserId, created.id))).rejects.toThrow();

    const [stillThere] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, created.id));
    expect(stillThere).toBeTruthy();
    const srRows = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, created.id));
    expect(srRows).toHaveLength(1);
  });

  it("B, A'nın yanlış kayıtlarını RLS altında hiç göremez (SELECT 0 satır)", async () => {
    if (!dbAvailable) {
      skipMessage("wrong_answers — cross-user SELECT izolasyonu");
      return;
    }

    await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "islem_hatasi",
        correctReasoning: "Yalnızca A görmeli",
        tags: [],
      }),
    );

    const bView = await withRlsDb(otherUserId, (tx) =>
      tx.select().from(wrongAnswers).where(eq(wrongAnswers.userId, userId)),
    );
    expect(bView).toHaveLength(0);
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
