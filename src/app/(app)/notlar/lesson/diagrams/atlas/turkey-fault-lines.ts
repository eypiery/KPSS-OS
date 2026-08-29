/**
 * Türkiye'nin iki büyük fay hattı — COG-02'den çıkarıldı (bkz.
 * docs/architecture/atlas-teaching-system.md §10.3). KAF/DAF verisi
 * önceden hem COG-02'de hem COG-13'te ayrı ayrı tanımlıydı (COG-13'ün kendi
 * yorumu bunu "COG-02'deki FaultLine ile aynı desen" diye zaten
 * işaretliyordu) — bu dosya paylaşılan tek kaynak olur. Bu tur yalnızca
 * COG-02'yi buradan tüketecek şekilde günceller; COG-13 henüz V2
 * pipeline'ından geçmediği için bu turda değiştirilmedi (tek konu kuralı) —
 * COG-13 işlendiğinde buradan import etmesi yeterli olacak.
 */

export type LatLon = { lat: number; lon: number };

/** Kuzey Anadolu Fayı — Marmara'dan Karlıova'ya (gerçek koordinat, GFAD/AFAD kaynaklı yayınlarla tutarlı genel güzergâh). */
export const KAF_LINE: ReadonlyArray<LatLon> = [
  { lon: 29.92, lat: 40.77 },
  { lon: 31.6, lat: 40.73 },
  { lon: 36.5, lat: 40.6 },
  { lon: 39.49, lat: 39.75 },
  { lon: 41.02, lat: 39.29 },
];

/** Doğu Anadolu Fayı — Karlıova'dan Maraş'a. */
export const DAF_LINE: ReadonlyArray<LatLon> = [
  { lon: 41.02, lat: 39.29 },
  { lon: 40.5, lat: 38.88 },
  { lon: 39.22, lat: 38.68 },
  { lon: 38.31, lat: 38.35 },
  { lon: 36.93, lat: 37.57 },
];
