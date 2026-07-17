import { MISTAKE_REASON_LABELS } from "@/app/(app)/yanlislar/labels";
import type { MistakeReason } from "@/db/schema/taxonomies";

/**
 * Köprü (C3) — Implementation Plan Sprint 4, Data Model FINAL §6 (D-1),
 * Tech Arch §4 C3 / §17 IP-4. Saf fonksiyon, IO yok, `wrong_answers`
 * satırından bir kartın iki yüzünü türetir; hiçbir yerden çağrılmaz (Sprint
 * 6'da Geri Getirme Derleyicisi tarafından kullanılacak).
 *
 * Soru yüzü = hata nedeni etiketi (mevcut Yanlış Defteri taksonomi
 * etiketleri, `yanlislar/labels.ts` — Reuse); cevap yüzü = canlı
 * `correct_reasoning`. `correctReasoning` DB'de NOT NULL olduğundan (Bölüm
 * 10.7) burada null-kontrolü gerekmez — imza bunu zaten yansıtır.
 */
export interface WrongAnswerBridgeSource {
  mistakeReason: MistakeReason;
  correctReasoning: string;
}

export interface DerivedCardFaces {
  questionFace: string;
  answerFace: string;
}

export function deriveWrongAnswerCardFaces(source: WrongAnswerBridgeSource): DerivedCardFaces {
  return {
    questionFace: MISTAKE_REASON_LABELS[source.mistakeReason],
    answerFace: source.correctReasoning,
  };
}

/**
 * D-2 türetimi (Data Model FINAL §8, Δ2/Δ3) — Geri Getirme Derleyicisi (C2),
 * Implementation Plan Sprint 6. Saf fonksiyon, IO yok.
 *
 * Uykuda = çıpanın tekrar döngüsü açıkça ÇIKMIŞ ya da ASKIYA ALINMIŞ:
 * SR maddesi 'kalici' ya da 'donduruldu', VEYA (yalnız-çıpalı kartlarda)
 * bağlı yanlış kaydı 'cozuldu'. Aktif = bunların dışındaki her durum
 * (döngüye hiç girmemiş dahil).
 *
 * Not: Bir tekrar oturumu kuyruğu yalnızca `status = 'aktif'` SR
 * maddelerini içerir (mevcut kuyruk seçimi, değişmez) — bu nedenle konu
 * çıpalı kartlar için bu fonksiyon o bağlamda her zaman "aktif" döner;
 * bu bir özel durum DEĞİL, kuralın genel tanımının o girdi kümesindeki
 * doğal sonucudur (`wrongAnswerStatus` yalnız-çıpalı kartlarda anlamlıdır
 * ve `sr_items.status`tan bağımsız değişebilir — `trg_wa_resolve`
 * `wrong_answers.status`ü değiştirirken `sr_items.status`e dokunmaz).
 */
export type SrItemStatusForCard = "aktif" | "kalici" | "donduruldu";
export type WrongAnswerStatusForCard = "acik" | "cozuldu";
export type CardActivityStatus = "aktif" | "uykuda";

export function deriveCardActivityStatus(input: {
  srStatus: SrItemStatusForCard;
  wrongAnswerStatus?: WrongAnswerStatusForCard;
}): CardActivityStatus {
  if (input.srStatus === "kalici" || input.srStatus === "donduruldu") return "uykuda";
  if (input.wrongAnswerStatus === "cozuldu") return "uykuda";
  return "aktif";
}
