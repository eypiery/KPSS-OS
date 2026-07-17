import { describe, expect, it } from "vitest";
import { MISTAKE_REASONS } from "@/db/schema/taxonomies";
import { MISTAKE_REASON_LABELS } from "@/app/(app)/yanlislar/labels";
import { deriveCardActivityStatus, deriveWrongAnswerCardFaces } from "../workbook";

/**
 * Implementation Plan S4 (birim testleri, DB'siz): D-1 türetimi — saf
 * fonksiyon, IO yok. `correctReasoning` tipte zorunlu (string) olduğundan
 * null/hata yolu yoktur — bu testler yalnızca girdi→çıktı eşlemesini
 * doğrular.
 */
describe("deriveWrongAnswerCardFaces", () => {
  it.each(MISTAKE_REASONS)("questionFace, '%s' için doğru taksonomi etiketini üretir", (reason) => {
    const result = deriveWrongAnswerCardFaces({ mistakeReason: reason, correctReasoning: "Doğru düşünce" });
    expect(result.questionFace).toBe(MISTAKE_REASON_LABELS[reason]);
  });

  it("answerFace, correctReasoning'i olduğu gibi (değiştirmeden) döner", () => {
    const result = deriveWrongAnswerCardFaces({
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "Tam olarak bu metin, hiç değişmeden.",
    });
    expect(result.answerFace).toBe("Tam olarak bu metin, hiç değişmeden.");
  });

  it("saf fonksiyondur — aynı girdi her zaman aynı çıktıyı üretir", () => {
    const input = { mistakeReason: "sure_baskisi" as const, correctReasoning: "X" };
    const first = deriveWrongAnswerCardFaces(input);
    const second = deriveWrongAnswerCardFaces(input);
    expect(first).toEqual(second);
  });
});

/**
 * Implementation Plan S6 (birim testleri, DB'siz): D-2 türetimi — Δ2/Δ3
 * kuralının TAM tanım kümesi burada doğrulanır (yalnızca C2'nin bir tekrar
 * oturumu içinde FİİLEN karşılaşabildiği alt küme değil — 'kalici'/
 * 'donduruldu' dalları, kuyruk seçimi zaten yalnızca 'aktif' SR maddelerini
 * getirdiğinden C2 bağlamında hiç tetiklenmez, ama kuralın kendisi genel
 * olarak doğru tanımlanmalıdır).
 */
describe("deriveCardActivityStatus", () => {
  it("srStatus 'aktif' ve wrongAnswerStatus yokken (konu çıpası) aktif döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "aktif" })).toBe("aktif");
  });

  it("srStatus 'kalici' iken uykuda döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "kalici" })).toBe("uykuda");
  });

  it("srStatus 'donduruldu' iken uykuda döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "donduruldu" })).toBe("uykuda");
  });

  it("srStatus 'aktif' ve wrongAnswerStatus 'acik' iken aktif döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "aktif", wrongAnswerStatus: "acik" })).toBe("aktif");
  });

  it("srStatus 'aktif' ve wrongAnswerStatus 'cozuldu' iken uykuda döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "aktif", wrongAnswerStatus: "cozuldu" })).toBe("uykuda");
  });

  it("srStatus 'kalici' baskındır — wrongAnswerStatus 'acik' olsa bile uykuda döner", () => {
    expect(deriveCardActivityStatus({ srStatus: "kalici", wrongAnswerStatus: "acik" })).toBe("uykuda");
  });
});
