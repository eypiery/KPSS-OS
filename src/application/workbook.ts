import { and, eq, inArray } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { srItems, workbookCards, wrongAnswers } from "@/db/schema";
import type { MistakeReason } from "@/db/schema/taxonomies";
import type { TekrarQueueItem } from "@/app/(app)/tekrarlar/data";
import {
  deriveCardActivityStatus,
  deriveWrongAnswerCardFaces,
  type CardActivityStatus,
} from "@/domain/workbook";
import type { CreateWorkbookCardInput, UpdateWorkbookCardInput } from "./workbook.schema";

export type { CreateWorkbookCardInput, UpdateWorkbookCardInput };

/**
 * Bakım (C5) çağrılarının ortak sonucu — Data Model FINAL Δ1: UA-6/UA-7
 * yalnızca E-1'e (yazılmış kart) uygulanır. Bir D-1 (yanlış-çıpalı, türetilmiş)
 * kart için "applied" DEĞİL "redirect" döner — hiçbir wrong_answers satırına
 * dokunulmaz (bu tam olarak Data Model Red Team F1'in önlediği hatadır).
 */
export type WorkbookCardMaintenanceResult =
  | { kind: "applied" }
  | { kind: "redirect"; wrongAnswerId: string };

/**
 * Verilen id, E-1 (workbook_cards) mi yoksa bir D-1 sürrogatı (wrong_answers.id
 * doğrudan kullanılır — D-1'in kendi satırı yoktur) mı — Tech Arch §5 RF-5
 * "anchor tipi kontrolü".
 */
async function resolveWorkbookCardKind(
  tx: RlsTx,
  userId: string,
  id: string,
): Promise<"e1" | "d1" | "not_found"> {
  const [e1] = await tx
    .select({ id: workbookCards.id })
    .from(workbookCards)
    .where(and(eq(workbookCards.id, id), eq(workbookCards.userId, userId)));
  if (e1) return "e1";

  const [d1] = await tx
    .select({ id: wrongAnswers.id })
    .from(wrongAnswers)
    .where(and(eq(wrongAnswers.id, id), eq(wrongAnswers.userId, userId)));
  if (d1) return "d1";

  return "not_found";
}

/**
 * Yakalama (C1) — Implementation Plan Sprint 2, Tech Arch §5 RF-1. UC-1
 * (fırsatçı) ve UC-2 (kapanış) aynı yazma yoludur; konu tamamlama işlemiyle
 * (bkz. `topics.ts` `setTopicCompletedCore`) hiçbir işlem/tetikleyici
 * paylaşmaz — bağımsız, tek satır, tek işlem (Tech Arch §10).
 *
 * P1-A: `actions/workbook.ts`'teki `"use server"` adaptöründen taşındı —
 * davranış değişmedi.
 */
export async function createWorkbookCardCore(
  tx: RlsTx,
  userId: string,
  data: CreateWorkbookCardInput,
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(workbookCards)
    .values({
      userId,
      topicId: data.topicId,
      questionFace: data.questionFace,
      answerFace: data.answerFace,
    })
    .returning({ id: workbookCards.id });

  return { id: inserted.id };
}

/**
 * Düzenle (UC-6) — yalnızca E-1. D-1 içinse UC-8: hiçbir şey değiştirilmez,
 * çağıran mevcut Yanlış Defteri düzenleme akışına yönlendirilir.
 */
export async function updateWorkbookCardCore(
  tx: RlsTx,
  userId: string,
  data: UpdateWorkbookCardInput,
): Promise<WorkbookCardMaintenanceResult> {
  const kind = await resolveWorkbookCardKind(tx, userId, data.id);

  if (kind === "not_found") throw new Error("Kart bulunamadı.");
  if (kind === "d1") return { kind: "redirect", wrongAnswerId: data.id };

  await tx
    .update(workbookCards)
    .set({ questionFace: data.questionFace, answerFace: data.answerFace })
    .where(and(eq(workbookCards.id, data.id), eq(workbookCards.userId, userId)));

  return { kind: "applied" };
}

/**
 * Sil (UC-7) — yalnızca E-1. D-1 içinse UC-8: hiçbir şey silinmez, çağıran
 * mevcut Yanlış Defteri silme akışına yönlendirilir (Δ1 — bu yönlendirme
 * `deleteWrongAnswerCore`'u ÇAĞIRMAZ; onu çağırmak Data Model Red Team
 * F1'in tam olarak önlediği kazara wrong_answers silmesi olurdu).
 */
export async function deleteWorkbookCardCore(
  tx: RlsTx,
  userId: string,
  id: string,
): Promise<WorkbookCardMaintenanceResult> {
  const kind = await resolveWorkbookCardKind(tx, userId, id);

  if (kind === "not_found") throw new Error("Kart bulunamadı.");
  if (kind === "d1") return { kind: "redirect", wrongAnswerId: id };

  await tx.delete(workbookCards).where(and(eq(workbookCards.id, id), eq(workbookCards.userId, userId)));

  return { kind: "applied" };
}

/**
 * Kapsam (C4) — Implementation Plan Sprint 5, Data Model FINAL §7 (D-3),
 * Tech Arch §4 C4 / §7 AP-3. Aktif "konu" SR maddelerinden hiç kartı
 * olmayanların topic_id kümesini döner — iki toplu sorgu (madde-başına
 * değil): (1) aktif konu maddeleri, (2) o konular için var olan kartlar.
 * Hiç aktif konu maddesi yoksa ikinci sorgu hiç atılmaz (FS A-14 — boş
 * fark kümesi de dahil olmak üzere sıfır maliyetli erken çıkış).
 */
export async function computeWorkbookCoverageGapCore(tx: RlsTx, userId: string): Promise<string[]> {
  const activeTopicItems = await tx
    .select({ topicId: srItems.topicId })
    .from(srItems)
    .where(and(eq(srItems.userId, userId), eq(srItems.refType, "konu"), eq(srItems.status, "aktif")));

  const activeTopicIds = activeTopicItems.map((row) => row.topicId).filter((id): id is string => id !== null);
  if (activeTopicIds.length === 0) return [];

  const cardsForTopics = await tx
    .select({ topicId: workbookCards.topicId })
    .from(workbookCards)
    .where(and(eq(workbookCards.userId, userId), inArray(workbookCards.topicId, activeTopicIds)));

  const topicIdsWithCards = new Set(cardsForTopics.map((row) => row.topicId));
  return activeTopicIds.filter((topicId) => !topicIdsWithCards.has(topicId));
}

export type CardFacePair = { questionFace: string; answerFace: string };

export type AssembledRetrievalItem = TekrarQueueItem & {
  cardStatus: CardActivityStatus;
  cards: CardFacePair[];
};

/**
 * Geri Getirme Derleyicisi (C2) — Implementation Plan Sprint 6, Tech Arch
 * §5 RF-2 / §7 Query Architecture. `queue` mevcut kuyruk seçiminin
 * (`getTekrarlarData`, Reuse — değişmez) ÇIKTISIDIR, buradan yeniden
 * seçilmez; bu, hem seçim/sıralama/cap mantığının TEK yerde kalmasını hem
 * de bu fonksiyonun gerçek oturum olmadan (sentetik kuyrukla) test
 * edilebilir olmasını sağlar. `queue`'yu üreten `getTekrarlarData()`
 * çağrısı `actions/workbook.ts`teki adapter'da kalır (bu fonksiyon RSC
 * veri okuma ağacına ait, application katmanına taşınmaz).
 *
 * Kuyruk uzunluğundan BAĞIMSIZ, sabit sayıda toplu sorgu atar (§7 AP-1,
 * IP-4): (1) kuyruktaki id'ler için topic_id/wrong_answer_id, (2) o
 * topic_id'ler için TÜM kartlar (FS A-1 — konu başına birden fazla kart
 * izinlidir, madde başına değil TEK sorguda), (3) o wrong_answer_id'ler
 * için wrong_answers satırları. (2)/(3) yalnızca ilgili küme boş değilse
 * atılır.
 *
 * D-2 (Aktif/Uykuda) her madde için hesaplanır (Δ2/Δ3). Bir yanlış-çıpalı
 * madde için wrong_answers satırı bulunamazsa (FL-8 — veri-seviyesi eksiklik,
 * transaction hatası değil) `cards: []` ile materyalsiz döner, hata
 * fırlatmaz — TP-3: Card/D-1 katmanının eksikliği SR akışını durdurmaz.
 * Card/D-1 sorgularının kendisinin (network/DB seviyesi) başarısız olma
 * senaryosu ve buna karşı arıza-toleranslı sarmalama Sprint 7'nin kapsamıdır
 * (Implementation Plan §5 Sprint 7) — bu sprint yalnızca "veri yok" durumunu
 * ele alır, "sorgu patladı" durumunu değil.
 */
export async function assembleRetrievalSessionCore(
  tx: RlsTx,
  userId: string,
  queue: TekrarQueueItem[],
): Promise<AssembledRetrievalItem[]> {
  if (queue.length === 0) return [];

  const ids = queue.map((item) => item.id);
  const anchors = await tx
    .select({ id: srItems.id, topicId: srItems.topicId, wrongAnswerId: srItems.wrongAnswerId })
    .from(srItems)
    .where(and(eq(srItems.userId, userId), inArray(srItems.id, ids)));
  const anchorById = new Map(anchors.map((row) => [row.id, row]));

  const topicIds = anchors.map((row) => row.topicId).filter((id): id is string => id !== null);
  const wrongAnswerIds = anchors.map((row) => row.wrongAnswerId).filter((id): id is string => id !== null);

  // P4-PERF-A: her ikisi de yalnızca `anchors`tan türetilir, birbirinden
  // bağımsız FARKLI tablolardır (`workbook_cards` vs `wrong_answers`) —
  // sıralı yerine paralel çalıştırılır.
  const [cards, wrongAnswerRows] = await Promise.all([
    topicIds.length > 0
      ? tx
          .select({
            topicId: workbookCards.topicId,
            questionFace: workbookCards.questionFace,
            answerFace: workbookCards.answerFace,
          })
          .from(workbookCards)
          .where(and(eq(workbookCards.userId, userId), inArray(workbookCards.topicId, topicIds)))
      : Promise.resolve([]),
    wrongAnswerIds.length > 0
      ? tx
          .select({
            id: wrongAnswers.id,
            mistakeReason: wrongAnswers.mistakeReason,
            correctReasoning: wrongAnswers.correctReasoning,
            status: wrongAnswers.status,
          })
          .from(wrongAnswers)
          .where(and(eq(wrongAnswers.userId, userId), inArray(wrongAnswers.id, wrongAnswerIds)))
      : Promise.resolve([]),
  ]);

  const cardsByTopic = new Map<string, CardFacePair[]>();
  for (const card of cards) {
    const list = cardsByTopic.get(card.topicId) ?? [];
    list.push({ questionFace: card.questionFace, answerFace: card.answerFace });
    cardsByTopic.set(card.topicId, list);
  }

  const wrongAnswerById = new Map<
    string,
    { mistakeReason: string; correctReasoning: string; status: "acik" | "cozuldu" }
  >();
  for (const row of wrongAnswerRows) wrongAnswerById.set(row.id, row);

  return queue.map((item) => {
    const anchor = anchorById.get(item.id);

    if (item.refType === "konu") {
      const cards = (anchor?.topicId ? cardsByTopic.get(anchor.topicId) : undefined) ?? [];
      return { ...item, cardStatus: deriveCardActivityStatus({ srStatus: "aktif" }), cards };
    }

    const wa = anchor?.wrongAnswerId ? wrongAnswerById.get(anchor.wrongAnswerId) : undefined;
    if (!wa) return { ...item, cardStatus: "aktif" as const, cards: [] };

    return {
      ...item,
      cardStatus: deriveCardActivityStatus({ srStatus: "aktif", wrongAnswerStatus: wa.status }),
      cards: [deriveWrongAnswerCardFaces({ mistakeReason: wa.mistakeReason as MistakeReason, correctReasoning: wa.correctReasoning })],
    };
  });
}
