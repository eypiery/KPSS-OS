/**
 * Atlas Teaching System — diyagram sınıflandırması.
 *
 * Her harita diyagramı KULLANIM AMACINA göre 4 sınıftan birine girer; her
 * sınıfın kendi maksimum render genişliği ve kompozisyon kuralı vardır.
 * `format` (vector/raster) YETERLİ değildi — bir "detail" (tek nokta yakın
 * çekim) diyagramı vektör olsa bile sınırsız büyütülürse kompozisyon bozulur
 * (kanıt: docs/architecture/atlas-teaching-system.md §5.4'teki görsel QA
 * notu — sıkı kırpılmış tarihsel harita kesitleri 1920px'te 5-6× büyüyüp
 * etiketleri kadraj dışına düşürüyordu). Bu yüzden GENİŞLİK KURALI artık
 * `kind` × `format` ikilisine göre belirlenir.
 *
 * - **overview**   — sayfa/bölüm düzeyinde 30 saniyelik özet; haritanın
 *   TAM doğal kapsamı gösterilir (Dünya, tüm Türkiye, tüm kıtalar). En
 *   büyük, en gösterişli render — atlas sayfasının "kapak haritası".
 * - **regional**    — bölgesel ölçek (Marmara, bir dünya bandı gibi anlamlı
 *   ama tüm-ülke/tüm-dünya olmayan bir alan). Overview kadar büyük
 *   gösterilebilir; ayrı tutulmasının nedeni gelecekte (Doğu Anadolu,
 *   Balkanlar, Orta Asya gibi) kendi kuralını alabilmesidir.
 * - **detail**      — tek bir nokta/olayın SIKI yakın çekimi (tek muharebe,
 *   tek boğaz geçidi) — daha geniş bir kaynağın küçük bir penceresi.
 *   Sınırsız büyütülürse rozet/yazı oranı bozulur ve kırpma kenarındaki
 *   etiketler kadraj dışına düşer; bu yüzden kompozisyon tavanı var.
 * - **diagram**     — coğrafi olmayan saf kavramsal karşılaştırma (trap
 *   diyagramları, zaman çizelgesi). Harita değildir; sabit, mütevazı bir
 *   kart genişliğinde kalır (bkz. mevcut `max-w-sm`/`max-w-md` kullanımı).
 */
export type DiagramKind = "overview" | "regional" | "detail" | "diagram";

/** "detail" sınıfının kompozisyon tavanı: doğal genişliğin katı (bkz. dosya başı kanıt notu). */
const DETAIL_MAX_MULTIPLIER = 1.5;
/** "diagram" sınıfının sabit kart genişliği (coğrafi olmayan karşılaştırmalar için). */
export const CONCEPT_DIAGRAM_MAX_WIDTH = 480;

/**
 * Bir diyagramın CSS `max-width` değerini hesaplar. `undefined` dönerse
 * sınır yok — sayfadaki kullanılabilir genişliği doldurabilir.
 */
export function getDiagramMaxWidth(kind: DiagramKind, format: "vector" | "raster", nativeWidth: number): number | undefined {
  // RASTER: sınıf ne olursa olsun gerçek piksel tavanı var — asla bulanıklaşmaz.
  if (format === "raster") return nativeWidth;

  switch (kind) {
    case "overview":
    case "regional":
      return undefined;
    case "detail":
      return nativeWidth * DETAIL_MAX_MULTIPLIER;
    case "diagram":
      return CONCEPT_DIAGRAM_MAX_WIDTH;
  }
}
