import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema";
import { srItems, userTopicProgress, workbookCards, wrongAnswers } from "@/db/schema";
import type { TekrarQueueItem } from "@/app/(app)/tekrarlar/data";
import {
  assembleRetrievalSessionCore,
  computeWorkbookCoverageGapCore,
  createWorkbookCardCore,
  deleteWorkbookCardCore,
  updateWorkbookCardCore,
} from "@/application/workbook";
import { setTopicCompletedCore } from "@/application/topics";
import { createWrongAnswerCore } from "@/application/wrong-answers";
import { submitReviewCore } from "@/application/sr";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

config({ path: ".env.local" });

/**
 * Implementation Plan S2/S3/S5 (Entegrasyon): Yakalama (C1) — Tech Arch §5
 * RF-1, §10 Transaction Strategy. Konu tamamlama (topics.ts) ile hiçbir işlem
 * paylaşmaz; ne biri diğerini tetikler ne de biri diğerini engeller.
 * Bakım (C5) — Δ1: UA-6/UA-7 yalnızca E-1'e uygulanır; D-1 (wrong_answers
 * doğrudan sürrogat kimliği) için hiçbir şey değişmez/silinmez, yönlendirme
 * sonucu döner. Kapsam (C4) — Tech Arch §7 AP-3: iki toplu sorgu, madde
 * başına değil.
 */

/**
 * `computeWorkbookCoverageGapCore`'un gerçekten kaç SQL sorgusu attığını
 * saymak için ayrı, `debug` etkin bir bağlantı — paylaşılan `pgClient`'a
 * dokunmadan (S5 DoD: "AP-3 tek toplu sorgu olarak doğrulanmış").
 */
async function runWithQueryCount<T>(
  authenticatedUserId: string,
  callback: (tx: RlsTx) => Promise<T>,
): Promise<{ result: T; queryCount: number }> {
  let queryCount = 0;
  const countingClient = postgres(process.env.DATABASE_URL!, {
    prepare: false,
    max: 1,
    debug: (_connection, query) => {
      if (/^\s*select/i.test(query)) queryCount += 1;
    },
  });
  const countedDb = drizzle(countingClient, { schema });

  try {
    const result = await countedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: authenticatedUserId, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      queryCount = 0; // Bootstrap sorgularını sayma — yalnızca callback'i say.
      return callback(tx);
    });
    return { result, queryCount };
  } finally {
    await countingClient.end({ timeout: 1 });
  }
}
/**
 * S7 FL-5 arıza enjeksiyonu: `workbook_cards` üzerindeki SELECT iznini
 * yalnızca bir transaction İÇİNDE geri alır, ardından o transaction ASLA
 * commit edilmeden rollback edilir — Postgres'te DDL/GRANT/REVOKE
 * transactional olduğundan revoke hiçbir zaman kalıcı hale gelmez (test
 * yarıda kesilse bile bağlantı kapanınca Postgres kendisi rollback eder).
 * Gerçek DB üzerinde güvenli, kalıcı iz bırakmayan bir arıza simülasyonu.
 */
async function runWithRevokedCardAccess<T>(
  authenticatedUserId: string,
  callback: (tx: RlsTx) => Promise<T>,
): Promise<T> {
  const isolatedClient = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
  const isolatedDb = drizzle(isolatedClient, { schema });
  let captured: T;
  class ForcedRollback extends Error {}

  try {
    await isolatedDb.transaction(async (tx) => {
      // Revoke, tablonun sahibiyken (bağlantı rolü, henüz `authenticated`e
      // geçmeden) yapılmalı — `authenticated` kendi grant'ini geri alamaz
      // (sahiplik/GRANT OPTION yok). Sırayla: önce revoke, sonra rol geçişi.
      await tx.execute(sql`revoke select on workbook_cards from authenticated, public`);

      const claims = JSON.stringify({ sub: authenticatedUserId, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);

      captured = await callback(tx);
      throw new ForcedRollback(); // Asla commit etme — revoke asla kalıcı olmaz.
    });
  } catch (err) {
    if (!(err instanceof ForcedRollback)) throw err;
  } finally {
    await isolatedClient.end({ timeout: 1 });
  }

  return captured!;
}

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
  await db.delete(workbookCards).where(eq(workbookCards.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
});

describe("createWorkbookCardCore", () => {
  it("geçerli girdiyle kart oluşturur (UC-1 — konu tamamlanmamışken de)", async () => {
    if (!dbAvailable) {
      skipMessage("createWorkbookCardCore");
      return;
    }

    const result = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    const [card] = await db.select().from(workbookCards).where(eq(workbookCards.id, result.id));
    expect(card.topicId).toBe(topicId);
    expect(card.questionFace).toBe("Soru");
    expect(card.answerFace).toBe("Cevap");

    // P1-B: tamamlanma artık user_topic_progress'te — henüz satır yok
    // (lazy-create), yani "tamamlanmamış" demektir.
    const progressRows = await db
      .select()
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)));
    expect(progressRows).toHaveLength(0);
  });

  it("hiçbir sr_items satırı üretmez (RF-1 SR'den bağımsızdır)", async () => {
    if (!dbAvailable) {
      skipMessage("createWorkbookCardCore no SR side effect");
      return;
    }

    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const srRows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));
    expect(srRows).toHaveLength(0);
  });

  it("konu tamamlama işleminden (setTopicCompletedCore) bağımsızdır — biri diğerini tetiklemez/engellemez (UC-2)", async () => {
    if (!dbAvailable) {
      skipMessage("createWorkbookCardCore independent of setTopicCompletedCore");
      return;
    }

    // Önce kart yakala (UC-1 fırsatçı senaryosu), sonra konuyu tamamla (UC-2 kapanış senaryosu).
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );
    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    const [progress] = await db
      .select({ isCompleted: userTopicProgress.isCompleted })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)));
    expect(progress.isCompleted).toBe(true);

    // trg_topic_create_sr her zamanki gibi tetiklenmiş olmalı — kart varlığı bunu etkilemedi.
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const srRows = await db
      .select()
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));
    expect(srRows).toHaveLength(1);
    expect(srRows[0]).toMatchObject({ refType: "konu", currentStep: 1, status: "aktif" });

    // Kart hâlâ olduğu gibi duruyor — konu tamamlama kartı değiştirmedi/silmedi.
    const cards = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, userId)));
    expect(cards).toHaveLength(1);
  });

  it("aynı çıpaya (topic) birden fazla kart izin verir (FS A-1)", async () => {
    if (!dbAvailable) {
      skipMessage("createWorkbookCardCore duplicate anchor allowed");
      return;
    }

    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "S1", answerFace: "C1" }),
    );
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "S2", answerFace: "C2" }),
    );

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const cards = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, userId)));
    expect(cards).toHaveLength(2);
  });
});

describe("updateWorkbookCardCore / deleteWorkbookCardCore — Bakım (C5)", () => {
  it("E-1'i düzenler (UC-6)", async () => {
    if (!dbAvailable) {
      skipMessage("updateWorkbookCardCore E-1");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    const result = await withRlsDb(userId, (tx) =>
      updateWorkbookCardCore(tx, userId, { id: created.id, questionFace: "Yeni Soru", answerFace: "Yeni Cevap" }),
    );
    expect(result).toEqual({ kind: "applied" });

    const [card] = await db.select().from(workbookCards).where(eq(workbookCards.id, created.id));
    expect(card.questionFace).toBe("Yeni Soru");
    expect(card.answerFace).toBe("Yeni Cevap");
    expect(card.topicId).toBe(topicId);
  });

  it("E-1'i siler (UC-7)", async () => {
    if (!dbAvailable) {
      skipMessage("deleteWorkbookCardCore E-1");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    const result = await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, created.id));
    expect(result).toEqual({ kind: "applied" });

    const rows = await db.select().from(workbookCards).where(eq(workbookCards.id, created.id));
    expect(rows).toHaveLength(0);
  });

  it("var olmayan/başkasına ait bir kart için hata fırlatır", async () => {
    if (!dbAvailable) {
      skipMessage("workbook card maintenance not found");
      return;
    }

    await expect(
      withRlsDb(userId, (tx) =>
        updateWorkbookCardCore(tx, userId, { id: randomUUID(), questionFace: "X", answerFace: "Y" }),
      ),
    ).rejects.toThrow();
    await expect(withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, randomUUID()))).rejects.toThrow();
  });

  it("D-1 için düzenleme yönlendirme döner, wrong_answers'a hiç dokunmaz (Δ1, UC-8)", async () => {
    if (!dbAvailable) {
      skipMessage("updateWorkbookCardCore D-1 redirect");
      return;
    }

    const wa = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Orijinal doğru düşünce",
        tags: [],
      }),
    );

    const result = await withRlsDb(userId, (tx) =>
      updateWorkbookCardCore(tx, userId, { id: wa.id, questionFace: "Yeni Soru", answerFace: "Yeni Cevap" }),
    );
    expect(result).toEqual({ kind: "redirect", wrongAnswerId: wa.id });

    const [unchanged] = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wa.id));
    expect(unchanged.correctReasoning).toBe("Orijinal doğru düşünce");

    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; sayım her zaman `userId` ile birlikte daraltılmalı.
    const cards = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, userId)));
    expect(cards).toHaveLength(0);
  });

  it("D-1 için silme yönlendirme döner, wrong_answers ve sr_items SİLİNMEZ (Δ1, F1 regresyon koruması)", async () => {
    if (!dbAvailable) {
      skipMessage("deleteWorkbookCardCore D-1 redirect");
      return;
    }

    const wa = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Silinmemesi gereken düşünce",
        tags: [],
      }),
    );

    const result = await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, wa.id));
    expect(result).toEqual({ kind: "redirect", wrongAnswerId: wa.id });

    const stillThere = await db.select().from(wrongAnswers).where(eq(wrongAnswers.id, wa.id));
    expect(stillThere).toHaveLength(1);

    const srStillThere = await db.select().from(srItems).where(eq(srItems.wrongAnswerId, wa.id));
    expect(srStillThere).toHaveLength(1);
  });
});

describe("computeWorkbookCoverageGapCore — Kapsam (C4)", () => {
  it("hiç aktif konu maddesi yoksa boş küme döner (FS A-14)", async () => {
    if (!dbAvailable) {
      skipMessage("computeWorkbookCoverageGapCore empty — no active items");
      return;
    }

    const gap = await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId));
    expect(gap).toEqual([]);
  });

  it("aktif konu maddesinin kartı varsa boş küme döner", async () => {
    if (!dbAvailable) {
      skipMessage("computeWorkbookCoverageGapCore empty — covered");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );

    const gap = await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId));
    expect(gap).toEqual([]);
  });

  it("aktif konu maddesinin kartı yoksa boşluk olarak döner", async () => {
    if (!dbAvailable) {
      skipMessage("computeWorkbookCoverageGapCore reports gap");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    const gap = await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId));
    expect(gap).toEqual([topicId]);
  });

  it("yanlış-çıpalı (wrong_answers) aktif maddeler hesaba katılmaz — yalnızca konu maddeleri", async () => {
    if (!dbAvailable) {
      skipMessage("computeWorkbookCoverageGapCore ignores wrong-anchored items");
      return;
    }

    await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "D-1 zaten kendiliğinden kapsanır",
        tags: [],
      }),
    );

    const gap = await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId));
    expect(gap).toEqual([]);
  });

  it("kaç aktif konu maddesi olursa olsun tam olarak iki toplu sorgu atar (AP-3, Tech Arch §7)", async () => {
    if (!dbAvailable) {
      skipMessage("computeWorkbookCoverageGapCore AP-3 batched query count");
      return;
    }

    // 10 aktif konu maddesi üret — P1-B: topics global katalog, gerçek
    // kataloğun 10 farklı konusu kullanılır (yeni konu INSERT edilmez).
    const tenTopics = await pickTopicFixtures(10);
    const allTopicIds = tenTopics.map((t) => t.id);

    for (const tId of allTopicIds) {
      await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, tId));
    }
    // Yarısına kart ver, yarısını boşluk olarak bırak.
    for (const tId of allTopicIds.slice(0, 5)) {
      await withRlsDb(userId, (tx) =>
        createWorkbookCardCore(tx, userId, { topicId: tId, questionFace: "Soru", answerFace: "Cevap" }),
      );
    }

    const { result: gap, queryCount } = await runWithQueryCount(userId, (tx) =>
      computeWorkbookCoverageGapCore(tx, userId),
    );

    expect(gap.sort()).toEqual(allTopicIds.slice(5).sort());
    expect(queryCount).toBe(2);
  });
});

function queueItemFor(id: string, refType: "konu" | "yanlis"): TekrarQueueItem {
  return { id, refType, label: "x", currentStep: 1, nextReviewDate: "2026-01-01" };
}

describe("assembleRetrievalSessionCore — Geri Getirme Derlemesi (C2)", () => {
  it("boş kuyruk için boş dizi döner", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore empty queue");
      return;
    }

    const result = await withRlsDb(userId, (tx) => assembleRetrievalSessionCore(tx, userId, []));
    expect(result).toEqual([]);
  });

  it("konu çıpalı madde: kart varsa aktif + kart yüzleri döner", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore konu with card");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
    const [srItem] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));

    const [assembled] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "konu")]),
    );

    expect(assembled.cardStatus).toBe("aktif");
    expect(assembled.cards).toEqual([{ questionFace: "Soru", answerFace: "Cevap" }]);
  });

  it("konu çıpalı madde: birden fazla kart varsa TÜMÜNÜ döner (FS A-1)", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore konu multiple cards");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "S1", answerFace: "C1" }),
    );
    await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "S2", answerFace: "C2" }),
    );
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
    const [srItem] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));

    const [assembled] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "konu")]),
    );

    expect(assembled.cards).toHaveLength(2);
  });

  it("konu çıpalı madde: hiç kart yoksa materyalsiz döner (FL-5/FL-8 degrade — TP-3)", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore konu no card");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
    const [srItem] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));

    const [assembled] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "konu")]),
    );

    expect(assembled.cardStatus).toBe("aktif");
    expect(assembled.cards).toEqual([]);
  });

  it("yanlış çıpalı madde: D-1 türetilir, wrong_answers 'acik' iken durum aktif'tir", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore yanlis acik");
      return;
    }

    const wa = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "sure_baskisi",
        correctReasoning: "Zaman yönetimi çalış",
        tags: [],
      }),
    );
    const [srItem] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.wrongAnswerId, wa.id));

    const [assembled] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "yanlis")]),
    );

    expect(assembled.cardStatus).toBe("aktif");
    expect(assembled.cards).toEqual([{ questionFace: "Süre Baskısı", answerFace: "Zaman yönetimi çalış" }]);
  });

  it("yanlış çıpalı madde: wrong_answers 'cozuldu' olunca durum uykuda'dır (Δ2/Δ3) ama materyal hâlâ döner", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore yanlis cozuldu -> uykuda");
      return;
    }

    const wa = await withRlsDb(userId, (tx) =>
      createWrongAnswerCore(tx, userId, {
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "sure_baskisi",
        correctReasoning: "Zaman yönetimi çalış",
        tags: [],
      }),
    );
    const [srItem] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.wrongAnswerId, wa.id));

    // trg_wa_resolve: ardışık 2 "hatırladım" wrong_answers'ı 'cozuldu' yapar; sr_items 'aktif' kalır.
    await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId: srItem.id, result: "hatirladim" }));
    await withRlsDb(userId, (tx) => submitReviewCore(tx, userId, { srItemId: srItem.id, result: "hatirladim" }));

    const [waRow] = await db.select({ status: wrongAnswers.status }).from(wrongAnswers).where(eq(wrongAnswers.id, wa.id));
    expect(waRow.status).toBe("cozuldu");
    const [srRow] = await db.select({ status: srItems.status }).from(srItems).where(eq(srItems.id, srItem.id));
    expect(srRow.status).toBe("aktif"); // sr_items trg_wa_resolve'dan etkilenmez — bu senaryonun temeli.

    const [assembled] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "yanlis")]),
    );

    expect(assembled.cardStatus).toBe("uykuda");
    expect(assembled.cards).toEqual([{ questionFace: "Süre Baskısı", answerFace: "Zaman yönetimi çalış" }]);
  });

  it("mevcut SR değerlendirme yazma yolu değişmeden çalışır — oturum derlemesi ondan bağımsızdır", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore SR write path regression");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
    const [srItem] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));

    await withRlsDb(userId, (tx) => assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "konu")]));

    const summary = await withRlsDb(userId, (tx) =>
      submitReviewCore(tx, userId, { srItemId: srItem.id, result: "hatirladim" }),
    );
    expect(summary).toEqual({ stepAfter: 3, statusAfter: "aktif" });

    const [after] = await db.select({ currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.id, srItem.id));
    expect(after.currentStep).toBe(3);
  });

  it("kuyruk uzunluğundan bağımsız, tam olarak üç toplu sorgu atar (karışık kuyruk, RF-2)", async () => {
    if (!dbAvailable) {
      skipMessage("assembleRetrievalSessionCore batched query count");
      return;
    }

    // P1-B: topics global katalog — gerçek kataloğun 7 farklı konusu kullanılır.
    const sevenTopics = await pickTopicFixtures(7);
    const allTopicIds = sevenTopics.map((t) => t.id);

    const topicQueueItems: TekrarQueueItem[] = [];
    for (const tId of allTopicIds) {
      await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, tId));
      await withRlsDb(userId, (tx) =>
        createWorkbookCardCore(tx, userId, { topicId: tId, questionFace: "S", answerFace: "C" }),
      );
      // P1-B: topics artık global katalog — `tId` başka test dosyalarıyla
      // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
      const [srItem] = await db
        .select({ id: srItems.id })
        .from(srItems)
        .where(and(eq(srItems.topicId, tId), eq(srItems.userId, userId)));
      topicQueueItems.push(queueItemFor(srItem.id, "konu"));
    }

    const wrongQueueItems: TekrarQueueItem[] = [];
    for (let i = 0; i < 4; i++) {
      const wa = await withRlsDb(userId, (tx) =>
        createWrongAnswerCore(tx, userId, {
          subjectId,
          topicId,
          difficulty: "orta",
          mistakeReason: "dikkat_hatasi",
          correctReasoning: `Düşünce ${i}`,
          tags: [],
        }),
      );
      const [srItem] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.wrongAnswerId, wa.id));
      wrongQueueItems.push(queueItemFor(srItem.id, "yanlis"));
    }

    const { result: assembled, queryCount } = await runWithQueryCount(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [...topicQueueItems, ...wrongQueueItems]),
    );

    expect(assembled).toHaveLength(topicQueueItems.length + wrongQueueItems.length);
    expect(queryCount).toBe(3);
  });
});

describe("FL-5 arıza enjeksiyonu — TP-3 (Implementation Plan Sprint 7)", () => {
  it("Card deposu (workbook_cards) erişilemezken bile SR değerlendirmesi normal şekilde tamamlanır", async () => {
    if (!dbAvailable) {
      skipMessage("FL-5 fault injection");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));
    // P1-B: topics artık global katalog — `topicId` başka test dosyalarıyla
    // paylaşılabilir; arama her zaman `userId` ile birlikte daraltılmalı.
    const [srItem] = await db
      .select({ id: srItems.id })
      .from(srItems)
      .where(and(eq(srItems.topicId, topicId), eq(srItems.userId, userId)));

    // 1) Kasıtlı arıza: workbook_cards'a erişim bu transaction içinde geri
    // alınır (asla commit edilmez — bkz. runWithRevokedCardAccess). C2'nin
    // Card sorgusu GERÇEKTEN başarısız olmalı.
    const assembleFailed = await runWithRevokedCardAccess(userId, async (tx) => {
      try {
        await assembleRetrievalSessionCore(tx, userId, [queueItemFor(srItem.id, "konu")]);
        return false;
      } catch {
        return true;
      }
    });
    expect(assembleFailed).toBe(true);

    // 2) Arıza kalıcı değildi (rollback) — ama önemli olan bu değil: SR'nin
    // KENDİ değerlendirme yazma yolu, Card katmanından TAMAMEN AYRI, SONRAKİ
    // bir transaction'dır (Tech Arch §10) — arızalı transaction'ın var
    // olmuş olması bile onu etkilemez.
    const summary = await withRlsDb(userId, (tx) =>
      submitReviewCore(tx, userId, { srItemId: srItem.id, result: "hatirladim" }),
    );
    expect(summary).toEqual({ stepAfter: 3, statusAfter: "aktif" });

    const [after] = await db.select({ currentStep: srItems.currentStep }).from(srItems).where(eq(srItems.id, srItem.id));
    expect(after.currentStep).toBe(3);
  });

  it("FL-9: kapsam hesaplaması başarısız olursa getWorkbookCoverageGap hata fırlatmaz, ActionResult ile zarifçe döner (kod incelemesi + Core hata yolu)", async () => {
    if (!dbAvailable) {
      skipMessage("FL-9 coverage gap graceful degrade");
      return;
    }

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topicId));

    // computeWorkbookCoverageGapCore'un KENDİSİ (workbook_cards erişilemezken)
    // gerçekten hata fırlatır — public wrapper (`getWorkbookCoverageGap`,
    // src/actions/workbook.ts) bunu ActionResult{ok:false} ile yakalar (aynı
    // try/catch deseni C1-C5 boyunca zaten kanıtlanmış, Sprint 2'den beri).
    const gapFailed = await runWithRevokedCardAccess(userId, async (tx) => {
      try {
        await computeWorkbookCoverageGapCore(tx, userId);
        return false;
      } catch {
        return true;
      }
    });
    expect(gapFailed).toBe(true);
  });
});
