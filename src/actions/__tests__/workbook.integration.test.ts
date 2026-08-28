import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { userTopicProgress, workbookCards } from "@/db/schema/legacy";
import type { TekrarQueueItem } from "@/app/(app)/tekrarlar/data";
import {
  assembleRetrievalSessionCore,
  computeWorkbookCoverageGapCore,
  createWorkbookCardCore,
  deleteWorkbookCardCore,
  updateWorkbookCardCore,
  type RetrievalWrongAnswerFace,
} from "@/application/workbook";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

config({ path: ".env.local" });

/**
 * Workbook (Çalışma Notlarım) `workbook_cards` uygulama katmanı — Core.
 *
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — bu modül artık HİÇBİR Progress-owned
 * tabloya (`sr_items` / `wrong_answers` / `sr_reviews`) dokunmaz: aktif "konu"
 * SR topic id'leri ve yanlış-cevap yüzleri çağıran tarafça Progress API'den
 * okunup buraya AÇIK parametre olarak geçirilir. Bu test yalnızca
 * `workbook_cards` davranış sözleşmelerini (Core) doğrular; sr/wrong-answer
 * seam'i `wrong-answer-photo.integration.test.ts` + progress-api seam testinde
 * kanıtlanır.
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
      queryCount = 0;
      return callback(tx);
    });
    return { result, queryCount };
  } finally {
    await countingClient.end({ timeout: 1 });
  }
}

/** S7 FL-5 — revoke `workbook_cards` SELECT inside a never-committed transaction. */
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
      await tx.execute(sql`revoke select on workbook_cards from authenticated, public`);
      const claims = JSON.stringify({ sub: authenticatedUserId, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      captured = await callback(tx);
      throw new ForcedRollback();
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
  [{ id: topicId }] = await pickTopicFixtures(1);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(workbookCards).where(eq(workbookCards.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
});

function konuQueueItem(topic: string | null): TekrarQueueItem {
  return { id: randomUUID(), refType: "konu", label: "x", currentStep: 1, nextReviewDate: "2026-01-01", topicId: topic, wrongAnswerId: null };
}
function yanlisQueueItem(waId: string): TekrarQueueItem {
  return { id: randomUUID(), refType: "yanlis", label: "x", currentStep: 1, nextReviewDate: "2026-01-01", topicId: null, wrongAnswerId: waId };
}

describe("createWorkbookCardCore — yalnızca workbook_cards", () => {
  it("geçerli girdiyle kart oluşturur (UC-1)", async () => {
    if (!dbAvailable) return skipMessage("createWorkbookCardCore");
    const result = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );
    const [card] = await db.select().from(workbookCards).where(eq(workbookCards.id, result.id));
    expect(card).toMatchObject({ topicId, questionFace: "Soru", answerFace: "Cevap" });
  });

  it("aynı çıpaya (topic) birden fazla kart izin verir (FS A-1)", async () => {
    if (!dbAvailable) return skipMessage("createWorkbookCardCore duplicate anchor");
    await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId, questionFace: "S1", answerFace: "C1" }));
    await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId, questionFace: "S2", answerFace: "C2" }));
    const cards = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.topicId, topicId), eq(workbookCards.userId, userId)));
    expect(cards).toHaveLength(2);
  });
});

describe("updateWorkbookCardCore / deleteWorkbookCardCore — Bakım (C5), workbook_cards-only", () => {
  it("yazılmış kartı günceller (updated=true)", async () => {
    if (!dbAvailable) return skipMessage("updateWorkbookCardCore");
    const created = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );
    const result = await withRlsDb(userId, (tx) =>
      updateWorkbookCardCore(tx, userId, { id: created.id, questionFace: "Yeni Soru", answerFace: "Yeni Cevap" }),
    );
    expect(result).toEqual({ updated: true });
    const [card] = await db.select().from(workbookCards).where(eq(workbookCards.id, created.id));
    expect(card).toMatchObject({ questionFace: "Yeni Soru", answerFace: "Yeni Cevap" });
  });

  it("yazılmış kartı siler (deleted=true)", async () => {
    if (!dbAvailable) return skipMessage("deleteWorkbookCardCore");
    const created = await withRlsDb(userId, (tx) =>
      createWorkbookCardCore(tx, userId, { topicId, questionFace: "Soru", answerFace: "Cevap" }),
    );
    const result = await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, created.id));
    expect(result).toEqual({ deleted: true });
    expect(await db.select().from(workbookCards).where(eq(workbookCards.id, created.id))).toHaveLength(0);
  });

  it("kart olmayan bir id için updated/deleted=false döner ve HİÇBİR şey fırlatmaz (D-1 çözümü adapter'a taşındı)", async () => {
    if (!dbAvailable) return skipMessage("workbook maintenance miss");
    const strayId = randomUUID();
    expect(
      await withRlsDb(userId, (tx) =>
        updateWorkbookCardCore(tx, userId, { id: strayId, questionFace: "X", answerFace: "Y" }),
      ),
    ).toEqual({ updated: false });
    expect(await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, strayId))).toEqual({ deleted: false });
  });

  it("başka kullanıcının kartını güncelleyemez/silemez (updated/deleted=false)", async () => {
    if (!dbAvailable) return skipMessage("workbook maintenance cross-user");
    const otherId = await createTestAuthUser();
    try {
      const otherCard = await withRlsDb(otherId, (tx) =>
        createWorkbookCardCore(tx, otherId, { topicId, questionFace: "B", answerFace: "B" }),
      );
      expect(
        await withRlsDb(userId, (tx) =>
          updateWorkbookCardCore(tx, userId, { id: otherCard.id, questionFace: "hack", answerFace: "hack" }),
        ),
      ).toEqual({ updated: false });
      expect(await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, otherCard.id))).toEqual({
        deleted: false,
      });
      // B's card intact.
      const [still] = await db.select().from(workbookCards).where(eq(workbookCards.id, otherCard.id));
      expect(still.questionFace).toBe("B");
      await db.delete(workbookCards).where(eq(workbookCards.userId, otherId));
    } finally {
      await deleteTestAuthUser(otherId).catch(() => {});
    }
  });
});

describe("computeWorkbookCoverageGapCore — Kapsam (C4), activeTopicIds AÇIK parametre", () => {
  it("boş aktif küme → boş boşluk", async () => {
    if (!dbAvailable) return skipMessage("coverage gap empty");
    expect(await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId, []))).toEqual([]);
  });

  it("aktif konu kartlıysa boşluk yok", async () => {
    if (!dbAvailable) return skipMessage("coverage gap covered");
    await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId, questionFace: "S", answerFace: "C" }));
    expect(await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId, [topicId]))).toEqual([]);
  });

  it("aktif konu kartsızsa boşluk olarak döner", async () => {
    if (!dbAvailable) return skipMessage("coverage gap reports");
    expect(await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId, [topicId]))).toEqual([topicId]);
  });

  it("kaç aktif konu olursa olsun TEK toplu sorgu (workbook_cards) atar", async () => {
    if (!dbAvailable) return skipMessage("coverage gap batched");
    const ten = (await pickTopicFixtures(10)).map((t) => t.id);
    for (const t of ten.slice(0, 5)) {
      await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId: t, questionFace: "S", answerFace: "C" }));
    }
    const { result: gap, queryCount } = await runWithQueryCount(userId, (tx) =>
      computeWorkbookCoverageGapCore(tx, userId, ten),
    );
    expect(gap.sort()).toEqual(ten.slice(5).sort());
    expect(queryCount).toBe(1);
  });
});

describe("assembleRetrievalSessionCore — Geri Getirme (C2), anchor + WA yüzleri AÇIK parametre", () => {
  const NO_FACES = new Map<string, RetrievalWrongAnswerFace>();

  it("boş kuyruk → boş dizi", async () => {
    if (!dbAvailable) return skipMessage("assemble empty");
    expect(await withRlsDb(userId, (tx) => assembleRetrievalSessionCore(tx, userId, [], NO_FACES))).toEqual([]);
  });

  it("konu çıpalı: kart varsa aktif + tüm kart yüzleri", async () => {
    if (!dbAvailable) return skipMessage("assemble konu cards");
    await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId, questionFace: "S1", answerFace: "C1" }));
    await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId, questionFace: "S2", answerFace: "C2" }));
    const [item] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [konuQueueItem(topicId)], NO_FACES),
    );
    expect(item.cardStatus).toBe("aktif");
    expect(item.cards).toHaveLength(2);
  });

  it("konu çıpalı: kart yoksa materyalsiz (TP-3 degrade)", async () => {
    if (!dbAvailable) return skipMessage("assemble konu no card");
    const [item] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [konuQueueItem(topicId)], NO_FACES),
    );
    expect(item).toMatchObject({ cardStatus: "aktif", cards: [] });
  });

  it("yanlış çıpalı: WA yüzü 'acik' → aktif + türetilmiş D-1 yüzü", async () => {
    if (!dbAvailable) return skipMessage("assemble yanlis acik");
    const waId = randomUUID();
    const faces = new Map<string, RetrievalWrongAnswerFace>([
      [waId, { mistakeReason: "sure_baskisi", correctReasoning: "Zaman yönetimi çalış", status: "acik" }],
    ]);
    const [item] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [yanlisQueueItem(waId)], faces),
    );
    expect(item.cardStatus).toBe("aktif");
    expect(item.cards).toEqual([{ questionFace: "Süre Baskısı", answerFace: "Zaman yönetimi çalış" }]);
  });

  it("yanlış çıpalı: WA yüzü 'cozuldu' → uykuda ama materyal döner", async () => {
    if (!dbAvailable) return skipMessage("assemble yanlis cozuldu");
    const waId = randomUUID();
    const faces = new Map<string, RetrievalWrongAnswerFace>([
      [waId, { mistakeReason: "sure_baskisi", correctReasoning: "Zaman yönetimi çalış", status: "cozuldu" }],
    ]);
    const [item] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [yanlisQueueItem(waId)], faces),
    );
    expect(item.cardStatus).toBe("uykuda");
    expect(item.cards).toHaveLength(1);
  });

  it("yanlış çıpalı: yüz haritada yoksa materyalsiz (TP-3)", async () => {
    if (!dbAvailable) return skipMessage("assemble yanlis missing face");
    const [item] = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, [yanlisQueueItem(randomUUID())], NO_FACES),
    );
    expect(item).toMatchObject({ cardStatus: "aktif", cards: [] });
  });

  it("kuyruk uzunluğundan bağımsız TEK toplu sorgu (workbook_cards) atar", async () => {
    if (!dbAvailable) return skipMessage("assemble batched");
    const seven = (await pickTopicFixtures(7)).map((t) => t.id);
    const queue: TekrarQueueItem[] = [];
    for (const t of seven) {
      await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, { topicId: t, questionFace: "S", answerFace: "C" }));
      queue.push(konuQueueItem(t));
    }
    const faces = new Map<string, RetrievalWrongAnswerFace>();
    for (let i = 0; i < 4; i++) {
      const waId = randomUUID();
      faces.set(waId, { mistakeReason: "dikkat_hatasi", correctReasoning: `d${i}`, status: "acik" });
      queue.push(yanlisQueueItem(waId));
    }
    const { result, queryCount } = await runWithQueryCount(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, queue, faces),
    );
    expect(result).toHaveLength(11);
    expect(queryCount).toBe(1);
  });
});

describe("FL-5 arıza enjeksiyonu — workbook_cards erişilemezken core fonksiyonlar hata fırlatır", () => {
  it("assembleRetrievalSessionCore, workbook_cards SELECT geri alınmışken hata fırlatır", async () => {
    if (!dbAvailable) return skipMessage("FL-5 assemble");
    const failed = await runWithRevokedCardAccess(userId, async (tx) => {
      try {
        await assembleRetrievalSessionCore(tx, userId, [konuQueueItem(topicId)], new Map());
        return false;
      } catch {
        return true;
      }
    });
    expect(failed).toBe(true);
  });

  it("computeWorkbookCoverageGapCore, workbook_cards SELECT geri alınmışken hata fırlatır", async () => {
    if (!dbAvailable) return skipMessage("FL-5 coverage");
    const failed = await runWithRevokedCardAccess(userId, async (tx) => {
      try {
        await computeWorkbookCoverageGapCore(tx, userId, [topicId]);
        return false;
      } catch {
        return true;
      }
    });
    expect(failed).toBe(true);
  });
});
