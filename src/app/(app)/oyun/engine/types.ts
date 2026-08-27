import type {
  GameResultDto,
  GameScope,
  GameSessionItemDto,
  ItemExplanation,
  SubmitGameAnswerResponse,
} from "@kpss/contracts";

/**
 * HIZLI TUR — istemci tarafı tipleri (DAĞITIK MİMARİ SONRASI).
 *
 * ══ OTORİTE DEĞİŞTİ ═══════════════════════════════════════════════════
 *
 * Bu dosya artık soru üretmez, doğruluk hesaplamaz, puan toplamaz. Bunların
 * tamamı `services/game-api` (sunucu) tarafındadır:
 *
 *   • Sorular          → Content API (kanonik yazılmış ders içeriği)
 *   • Doğru/yanlış     → Game API (`POST /v1/sessions/:id/answers`)
 *   • Puan / kombo     → Game API (aynı yanıt)
 *   • Nihai sonuç      → Game API (`POST /v1/sessions/:id/finish`)
 *
 * Bu yüzden tipler `@kpss/contracts`ten YENİDEN TANIMLANMAZ, doğrudan
 * kullanılır — istemcinin kendi paralel modelini tutması, sunucuyla
 * sessizce ayrışabilecek ikinci bir doğruluk kaynağı yaratırdı.
 *
 * İstemcide kalan tek şey SUNUM DURUMUDUR: hangi soru ekranda, hangi şık
 * seçildi, animasyon nerede (bkz. `run-machine.ts`).
 */

/** Kapsam sözleşmesi sunucuyla ORTAK — istemci kendi kopyasını tutmaz. */
export type RunScope = GameScope;

/** Ekrandaki soru. `correctIndex` ve `explanation` BİLEREK yoktur. */
export type RunItem = GameSessionItemDto;

/** Tur uzunluğu — sunucu da 10 kullanır; burada yalnızca gösterim içindir. */
export const RUN_LENGTH = 10;

/** Kombonun kutlama eşiği — tamamen görsel bir eşik. */
export const COMBO_CELEBRATION_THRESHOLD = 5;

/**
 * Cevaplanmış bir sorunun kaydı.
 *
 * `isCorrect`, `correctIndex`, `explanation`, `points`, `comboAfter`
 * alanlarının HEPSİ sunucu yanıtından kopyalanır; istemci hiçbirini
 * hesaplamaz veya tahmin etmez. `selectedIndex` ve `elapsedMs` istemcinin
 * ölçtüğü etkileşim verisidir ve zaten sunucuya GÖNDERİLEN değerlerdir.
 */
export type AnswerRecord = {
  itemId: string;
  /** `null` = süre doldu (kullanıcı seçim yapmadı). */
  selectedIndex: number | null;
  isCorrect: boolean;
  correctIndex: number;
  explanation: ItemExplanation;
  points: number;
  comboAfter: number;
  elapsedMs: number;
};

/** Sunucu yanıtını ekran kaydına çevirir — türetme yok, yalnızca taşıma. */
export function toAnswerRecord(
  response: SubmitGameAnswerResponse,
  selectedIndex: number | null,
  elapsedMs: number,
): AnswerRecord {
  return {
    itemId: response.itemId,
    selectedIndex,
    isCorrect: response.isCorrect,
    correctIndex: response.correctIndex,
    explanation: response.explanation,
    points: response.pointsAwarded,
    comboAfter: response.comboAfter,
    elapsedMs,
  };
}

export type RunResult = GameResultDto;
