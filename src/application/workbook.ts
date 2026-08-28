import { and, eq, inArray } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { workbookCards } from "@/db/schema";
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
 * Bölüm 5 (Data Model FINAL) — "Çalışma Notlarım" (workbook) kartlarının
 * (`workbook_cards`) uygulama katmanı.
 *
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — `workbook_cards` Core'da kalır (residual,
 * bilinçli). Bu modül ARTIK hiçbir Progress-owned tabloya (`wrong_answers` /
 * `sr_items` / `sr_reviews`) DOKUNMAZ: D-1 (yanlış-çıpalı sürrogat) çözümü ve
 * aktif "konu" SR maddesi / yanlış-cevap yüzü bilgisi çağıran (adapter) tarafça
 * Progress API'den okunup buraya AÇIK parametre olarak geçirilir.
 *
 * NOT (kapsam): bu modülün action sarmalayıcıları (`src/actions/workbook.ts`)
 * bu commit itibarıyla üründe HİÇBİR UI tarafından çağrılmıyor (unwired
 * workbook v1) — sınır onarımı davranışı korur ama yeni bir bağımlılık
 * eklemez.
 */

/**
 * Yakalama (C1) — konu tamamlama işlemiyle hiçbir işlem/tetikleyici paylaşmaz;
 * bağımsız, tek satır, tek işlem.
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
 * Düzenle (UC-6) — yalnızca yazılmış bir E-1 kartını (`workbook_cards`) günceller.
 * `updated=false` → verilen id bir `workbook_cards` satırı DEĞİL; çağıran (adapter)
 * bunun bir D-1 (wrong_answers) sürrogatı mı yoksa geçersiz mi olduğunu Progress
 * API üzerinden çözer (UC-8 yönlendirme / "bulunamadı").
 */
export async function updateWorkbookCardCore(
  tx: RlsTx,
  userId: string,
  data: UpdateWorkbookCardInput,
): Promise<{ updated: boolean }> {
  const updated = await tx
    .update(workbookCards)
    .set({ questionFace: data.questionFace, answerFace: data.answerFace })
    .where(and(eq(workbookCards.id, data.id), eq(workbookCards.userId, userId)))
    .returning({ id: workbookCards.id });

  return { updated: updated.length > 0 };
}

/**
 * Sil (UC-7) — yalnızca yazılmış bir E-1 kartını (`workbook_cards`) siler.
 * `deleted=false` → yukarıdaki `updateWorkbookCardCore` ile aynı çağıran-tarafı
 * çözümü uygulanır. Bir D-1 sürrogatı bu yolda ASLA silinmez (Data Model Red
 * Team F1 — kazara `wrong_answers` silmesi engeli).
 */
export async function deleteWorkbookCardCore(
  tx: RlsTx,
  userId: string,
  id: string,
): Promise<{ deleted: boolean }> {
  const deleted = await tx
    .delete(workbookCards)
    .where(and(eq(workbookCards.id, id), eq(workbookCards.userId, userId)))
    .returning({ id: workbookCards.id });

  return { deleted: deleted.length > 0 };
}

/**
 * Kapsam (C4) — verilen aktif "konu" SR maddesi topic_id kümesinden hiç
 * `workbook_cards` kartı olmayanları döner. `activeTopicIds` Progress API'den
 * (`getActiveReviewTopicIds`) gelir — bu modül `sr_items` OKUMAZ.
 */
export async function computeWorkbookCoverageGapCore(
  tx: RlsTx,
  userId: string,
  activeTopicIds: string[],
): Promise<string[]> {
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

export type RetrievalWrongAnswerFace = {
  mistakeReason: string;
  correctReasoning: string;
  status: "acik" | "cozuldu";
};

/**
 * Geri Getirme Derleyicisi (C2) — `queue` mevcut kuyruk seçiminin çıktısıdır
 * (yeniden seçilmez). Her `TekrarQueueItem` artık kendi SR çıpasını (topicId /
 * wrongAnswerId) taşır (Progress `SrItemDto`'sundan), bu yüzden bu fonksiyon
 * `sr_items` OKUMAZ. Yanlış-çıpalı maddelerin yüz bilgisi (`mistakeReason` /
 * `correctReasoning` / `status`) çağıran tarafça Progress API'den toplu okunup
 * `wrongAnswerFacesById` ile geçirilir — bu fonksiyon `wrong_answers` OKUMAZ.
 *
 * Yalnızca `workbook_cards` (Core, residual) okunur — kuyruk uzunluğundan
 * bağımsız TEK toplu sorgu. Bir yanlış-çıpalı madde için yüz bilgisi
 * bulunamazsa `cards: []` ile materyalsiz döner (TP-3 — Card/D-1 katmanı
 * eksikliği SR akışını durdurmaz).
 */
export async function assembleRetrievalSessionCore(
  tx: RlsTx,
  userId: string,
  queue: TekrarQueueItem[],
  wrongAnswerFacesById: Map<string, RetrievalWrongAnswerFace>,
): Promise<AssembledRetrievalItem[]> {
  if (queue.length === 0) return [];

  const topicIds = queue.map((item) => item.topicId).filter((id): id is string => id !== null);

  const cards =
    topicIds.length > 0
      ? await tx
          .select({
            topicId: workbookCards.topicId,
            questionFace: workbookCards.questionFace,
            answerFace: workbookCards.answerFace,
          })
          .from(workbookCards)
          .where(and(eq(workbookCards.userId, userId), inArray(workbookCards.topicId, topicIds)))
      : [];

  const cardsByTopic = new Map<string, CardFacePair[]>();
  for (const card of cards) {
    const list = cardsByTopic.get(card.topicId) ?? [];
    list.push({ questionFace: card.questionFace, answerFace: card.answerFace });
    cardsByTopic.set(card.topicId, list);
  }

  return queue.map((item) => {
    if (item.refType === "konu") {
      const topicCards = (item.topicId ? cardsByTopic.get(item.topicId) : undefined) ?? [];
      return { ...item, cardStatus: deriveCardActivityStatus({ srStatus: "aktif" }), cards: topicCards };
    }

    const wa = item.wrongAnswerId ? wrongAnswerFacesById.get(item.wrongAnswerId) : undefined;
    if (!wa) return { ...item, cardStatus: "aktif" as const, cards: [] };

    return {
      ...item,
      cardStatus: deriveCardActivityStatus({ srStatus: "aktif", wrongAnswerStatus: wa.status }),
      cards: [
        deriveWrongAnswerCardFaces({
          mistakeReason: wa.mistakeReason as MistakeReason,
          correctReasoning: wa.correctReasoning,
        }),
      ],
    };
  });
}
