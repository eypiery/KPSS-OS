import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * SERIALIZABLE transaction retry yardımcısı — Final Audit Finding A.
 *
 * Postgres, SERIALIZABLE izolasyonda birbiriyle çakışan (veya predicate-lock
 * yanlış pozitifiyle çakışıyor SANILAN) eşzamanlı transaction'lardan birini
 * SQLSTATE 40001 (`serialization_failure`) ile iptal eder ve hata mesajında
 * AÇIKÇA yeniden denemeyi önerir ("The transaction might succeed if
 * retried"). SERIALIZABLE kullanmak, bu retry sözleşmesini de üstlenmek
 * demektir — izolasyonu alıp retry'ı almamak, çelişmeyen eşzamanlı
 * operasyonların spurious hatayla kaybedilmesine yol açar (bu, test
 * suite'inde ~%35 oranında gözlemlenen, tekrarlanabilir bir üretim
 * güvenilirlik kusuruydu).
 *
 * Yalnızca 40001 yeniden denenir — iş-kuralı redleri (`err(...)` dönüşleri)
 * exception DEĞİLDİR ve buradan geçmez; diğer tüm hatalar (FK ihlali,
 * bağlantı kopması vb.) İLK seferde olduğu gibi fırlatılır.
 */
const SERIALIZATION_FAILURE_SQLSTATE = "40001";
const MAX_ATTEMPTS = 3;

/** Hata zincirinde (error → cause → ...) SQLSTATE 40001 arar — Drizzle, postgres.js hatasını `cause` içinde sarmalayabilir. */
export function isSerializationFailure(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    if ((current as { code?: unknown }).code === SERIALIZATION_FAILURE_SQLSTATE) return true;
    current = current.cause;
  }
  return false;
}

/**
 * `operation`ı (her denemede SIFIRDAN) çalıştırır; yalnızca 40001'de, en
 * fazla `MAX_ATTEMPTS` denemeye kadar yeniden dener. Çakışan transaction
 * zaten commit ETMİŞ olduğu için (bizimkinin iptal nedeni odur) beklemesiz
 * anında retry yeterlidir.
 *
 * SÖZLEŞME (çağıranın uyması ZORUNLU ön koşullar — tip sistemi bunları
 * denetleyemez, ihlal sessizce yan-etki ÇOĞALTIR):
 *
 * 1. `operation`, her çağrıda KENDİ taze transaction'ını açmalıdır
 *    (`db.transaction(...)` çağrısı closure'ın İÇİNDE olmalı) — iptal
 *    edilen deneme böylece kalıcı hiçbir yazım bırakmaz.
 * 2. `operation`ın TÜM yan etkileri o transaction'ın İÇİNDE kalmalıdır.
 *    Transaction-dışı yan etki taşıyan bir callback (kuyruk/queue, webhook,
 *    harici API, audit yazımı, notification, metrics, cache, AI çağrısı,
 *    best-effort fan-out, başarı logu dahil HERHANGİ bir IO) buraya
 *    SARILMAMALIDIR — retry, o yan etkiyi denemede bir kez daha çalıştırır.
 * 3. `operation`, closure/modül/sınıf durumu MUTASYONA UĞRATMAMALIDIR —
 *    sıfırdan yeniden çalıştırılmak her denemede aynı anlama gelmelidir.
 *
 * (Referans doğru kullanım: `DrizzlePageService.appendBlock` — tüm okuma/
 * yazımlar tek SERIALIZABLE transaction içinde, başarı logu sarmalayıcının
 * DIŞINDA `result.ok` kapısıyla.)
 */
export async function withSerializationRetry<T>(
  logger: Logger,
  context: Readonly<Record<string, unknown>>,
  operation: () => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !isSerializationFailure(error)) throw error;
      logger.warn("serialization çakışması (SQLSTATE 40001) — transaction yeniden deneniyor", {
        ...context,
        attempt,
        maxAttempts: MAX_ATTEMPTS,
      });
    }
  }
}
