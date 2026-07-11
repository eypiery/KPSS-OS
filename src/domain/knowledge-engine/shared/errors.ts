/**
 * Knowledge Engine — ortak hata tipleri.
 *
 * Technical Architecture §17 (Error Handling Strategy): doğrulama
 * hataları exception değil, structured result'tır (bkz. `validation-report.ts`);
 * AI hataları exception değil, kapalı sinyal kümesidir (bkz. `ai-signals.ts`).
 * Bu dosya yalnızca *gerçek* istisnai durumlar için tiplenmiş hata sınıfları
 * tanımlar: yetkilendirme ihlali (§17 "typed ForbiddenError carrying the
 * RACI cell") ve jenerik kimlik geçersizliği (ids.ts tarafından kullanılır).
 */

export abstract class KnowledgeEngineError extends Error {
  abstract readonly code: string;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/**
 * Technical Architecture §17: "Authorization violations throw a typed
 * `ForbiddenError` carrying the RACI cell that denied the action
 * (traceable to Governance §6)."
 */
export class ForbiddenError extends KnowledgeEngineError {
  readonly code = "FORBIDDEN";

  constructor(
    public readonly raciCell: string,
    message = `Yetkilendirme reddedildi: RACI hücresi "${raciCell}" bu eylemi karşılamıyor.`,
  ) {
    super(message);
  }
}

/** Branded id kurucuları (`ids.ts`) tarafından fırlatılır — jenerik altyapı hatası, iş kuralı değildir. */
export class InvalidIdError extends KnowledgeEngineError {
  readonly code = "INVALID_ID";

  constructor(brand: string, value: string) {
    super(`Geçersiz ${brand}: "${value}" boş olamaz.`);
  }
}
