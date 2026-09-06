/**
 * Red Team Wave 2 — C-08 (ERR-01). Server Action'ların istemciye dönebileceği
 * hata metinlerinin TEK karar noktası.
 *
 * SORUN: her action `catch (err) { return { ok:false, error: err instanceof
 * Error ? err.message : "..." } }` deseniyle YAKALADIĞI HER ŞEYİ olduğu gibi
 * istemciye yazıyordu. Bu, `application/*`'ın kasıtlı domain mesajları
 * ("Kayıt bulunamadı.") için doğru davranıştı — ama aynı `catch` Postgres/
 * Drizzle/Supabase/Storage hatalarını da yakalıyor ve constraint adları,
 * tablo/kolon adları, SQLSTATE metni, SQL parçaları gibi iç ayrıntıları
 * sızdırıyordu.
 *
 * ÇÖZÜM (allowlist, blocklist DEĞİL): yalnızca uygulamanın KENDİ attığı,
 * bilinen-güvenli domain mesajları geçer; geri kalan her şey operasyona
 * uygun, sabit bir Türkçe mesaja indirgenir. Allowlist tercih edilir çünkü
 * bir blocklist ("SQLSTATE içeriyorsa maskele") gelecekteki bilinmeyen
 * sağlayıcı metinlerinde sessizce başarısız olur — allowlist fail-closed'dır.
 *
 * Bu bir framework DEĞİL: tek bir `Error` alt tipi + tek bir `toSafeError`
 * fonksiyonu. Yeni bir domain mesajı eklemek için `DomainError` fırlatmak
 * yeterlidir.
 */

/**
 * Uygulamanın bilinçli olarak ürettiği, kullanıcıya gösterilmesi GÜVENLİ
 * hata. `application/*` katmanındaki iş kuralı ihlalleri bunu kullanır.
 */
export class DomainError extends Error {
  readonly isDomainError = true as const;

  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

export function isDomainError(err: unknown): err is DomainError {
  // `instanceof` yerine yapısal kontrol: aynı modülün iki ayrı kopyası
  // (Next.js server/client graph'ında mümkün) `instanceof`'u sessizce
  // başarısız kılabilir — bayrak kontrolü bu tuzağa düşmez.
  return (
    err instanceof Error &&
    (err as Partial<DomainError>).isDomainError === true
  );
}

/**
 * `application/*` katmanının halen düz `new Error(...)` ile fırlattığı,
 * denetlenmiş ve güvenli olduğu DOĞRULANMIŞ domain mesajları. Wave 2'de
 * tüm çağrı yerlerini `DomainError`a çevirmek yerine bu allowlist tutuldu:
 * daha küçük ve daha az riskli bir değişiklik (mevcut testlerin beklediği
 * mesajlar aynen korunur), ve yeni kod doğrudan `DomainError` kullanabilir.
 *
 * Bu listeye YALNIZCA uygulama tarafından yazılmış, sabit, veri içermeyen
 * metinler eklenebilir — asla bir sağlayıcı/DB mesajı.
 */
const SAFE_DOMAIN_MESSAGES: ReadonlySet<string> = new Set([
  "Oturum bulunamadı.",
  "Kayıt bulunamadı.",
  "Kart bulunamadı.",
  "Konu bulunamadı.",
  "İçgörü bulunamadı.",
  "Program günü bulunamadı.",
  "Ertesi gün program takviminde bulunamadı.",
  "Bu gün zaten dinlenme günü olarak ilan edilmiş.",
  "Aktif tekrar maddesi bulunamadı.",
  "Hesap silinemedi. Lütfen tekrar deneyin.",
  "Bu fotoğrafa erişim yetkiniz yok.",
  "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut veri korunmak üzere reddedildi.",
  "Çok fazla istek gönderildi. Lütfen bir süre sonra tekrar deneyin.",
]);

/**
 * Sabit olmayan ama gövdesi tamamen UYGULAMA tarafından üretilen (kullanıcı
 * girdisi veya sağlayıcı metni içermeyen) güvenli mesaj önekleri — ör. C-04
 * sınır aşımı mesajları sayı içerir, bu yüzden set ile eşleşemez.
 */
const SAFE_DOMAIN_PREFIXES: readonly string[] = [
  "İçe aktarım çok büyük:",
  "Dışa aktarım çok büyük:",
];

function isSafeDomainMessage(message: string): boolean {
  if (SAFE_DOMAIN_MESSAGES.has(message)) return true;
  return SAFE_DOMAIN_PREFIXES.some((prefix) => message.startsWith(prefix));
}

/**
 * Bir `catch` bloğundaki bilinmeyen hatayı istemciye dönebilecek güvenli bir
 * metne çevirir ve altyapı hatalarını sunucuda yapılandırılmış olarak loglar.
 *
 * @param err yakalanan değer (her şey olabilir)
 * @param fallback bu operasyona uygun, kullanıcıya gösterilecek genel mesaj
 *                 (ör. "Kayıt başarısız.") — UX'i korumak için operasyona
 *                 özgü kalır, tek tip "Bir hata oluştu." DEĞİL
 * @param context log'a yazılacak operasyon etiketi (ör. "createExam")
 */
/**
 * `referential-integrity.integration.test.ts`teki `expectFkRejection` ile aynı desen —
 * postgres-js hatası (constraint adı dahil) `.cause` zincirinde yaşar, üst
 * seviye `Error.message` yalnızca sorguyu gösterir. SOCIAL-S1/S2'de birden
 * fazla application dosyasında (profile/relationships/posts) aynı kontrol
 * gerektiğinden buraya (genel hata-çevirme modülü) taşındı.
 */
export function causeChainIncludes(err: unknown, needle: string): boolean {
  let current: unknown = err;
  while (current instanceof Error) {
    if (current.message.includes(needle)) return true;
    current = current.cause;
  }
  return false;
}

export function toSafeError(err: unknown, fallback: string, context: string): string {
  if (isDomainError(err)) return err.message;
  if (err instanceof Error && isSafeDomainMessage(err.message)) return err.message;

  // Altyapı/beklenmeyen hata: istemciye yalnızca `fallback` gider. Sunucuda
  // teşhis için mesaj + hata adı loglanır. Kullanıcı payload'ı, secret,
  // token, parola ASLA loglanmaz — buraya yalnızca hata nesnesi girer.
  console.error(`[${context}] beklenmeyen hata`, {
    name: err instanceof Error ? err.name : typeof err,
    message: err instanceof Error ? err.message : String(err),
  });
  return fallback;
}
