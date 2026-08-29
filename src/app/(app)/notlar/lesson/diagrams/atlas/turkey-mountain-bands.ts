/**
 * Türkiye'nin başlıca dağ sırası/plato bantları — gerçek coğrafi konuma göre
 * yaklaşık dikdörtgen bantlar (COG-03'ten çıkarıldı, `turkey-border.ts`'teki
 * gerçek sınır verisiyle aynı ilke: harita yeniden çizilmez, üzerine gerçek
 * konum bilgisi konur — ama bu bantlar hassas bir sınır poligonu değil,
 * "bu dağ sırası/plato genel olarak burada" düzeyinde bir öğretim
 * yaklaşıklaması. Kuzey Anadolu Dağları = Karadeniz kıyı şeridi, Toros
 * Dağları = Akdeniz kıyı şeridi (karstik alanla örtüşür), İç/Doğu Anadolu
 * platoları = orta-doğu Anadolu).
 *
 * Kullanan konular: COG-03 (Dış Kuvvetler/Yer Şekilleri, ilk tanıtan).
 * COG-02 ve COG-13'ün kendi fay hattı/volkan verisi bu dosyadan ayrıdır ve
 * bu turda dokunulmadı — bkz. docs/architecture/atlas-teaching-system.md §10.
 */

export type LatLon = { lat: number; lon: number };

/** Kuzey Anadolu Dağları — Karadeniz kıyı şeridi boyunca (gerçek yaklaşık konum). */
export const KUZEY_ANADOLU_BAND: ReadonlyArray<LatLon> = [
  { lat: 41.5, lon: 26.0 },
  { lat: 41.5, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];

/** Toros Dağları — Akdeniz kıyı şeridi boyunca (gerçek yaklaşık konum, karstik alan ile örtüşür). */
export const TOROS_BAND: ReadonlyArray<LatLon> = [
  { lat: 37.7, lon: 29.0 },
  { lat: 37.7, lon: 38.0 },
  { lat: 36.2, lon: 38.0 },
  { lat: 36.2, lon: 29.0 },
];

/** İç Anadolu Platosu — gerçek yaklaşık konum. */
export const IC_ANADOLU_PLATO: ReadonlyArray<LatLon> = [
  { lat: 40.5, lon: 31.0 },
  { lat: 40.5, lon: 36.0 },
  { lat: 37.5, lon: 36.0 },
  { lat: 37.5, lon: 31.0 },
];

/** Doğu Anadolu Platosu — gerçek yaklaşık konum. */
export const DOGU_ANADOLU_PLATO: ReadonlyArray<LatLon> = [
  { lat: 40.5, lon: 38.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 37.5, lon: 44.0 },
  { lat: 37.5, lon: 38.0 },
];
