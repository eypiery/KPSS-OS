/**
 * Atlas Teaching System — base-map registry.
 *
 * Tasarım dokümanı: docs/architecture/atlas-teaching-system.md (§3, §4).
 *
 * Her kayıt GERÇEK, açık lisanslı, üçüncü taraf bir kaynağa işaret eder —
 * AI ile üretilmiş veya elle yeniden çizilmiş hiçbir harita buraya girmez.
 * Yeni bir bölge/ölçek gerektiğinde önce docs/architecture'daki §3 araştırma
 * protokolü uygulanır, sonra buraya gerçek `sourceUrl`/`attribution` ile
 * eklenir — placeholder/varsayımsal kayıt YOK.
 */

export type MapRegionId =
  | "turkiye"
  | "marmara"
  | "dogu-anadolu"
  | "guneydogu-anadolu"
  | "balkanlar"
  | "orta-asya"
  | "osmanli-en-genis"
  | "kafkaslar"
  | "dunya"
  | (string & {});

export type MapLicense =
  | "CC-BY-SA-3.0"
  | "CC-BY-SA-4.0"
  | "CC-BY-4.0"
  | "GFDL-1.2"
  | "public-domain"
  | "ODbL-1.0";

export interface BaseMapBounds {
  latMax: number;
  latMin: number;
  lonMin: number;
  lonMax: number;
}

export interface BaseMapSource {
  id: string;
  region: MapRegionId;
  label: string;
  variant: "blank" | "relief" | "satellite" | "historical-political" | "physical";
  /**
   * "vector" (SVG) kaynaklar çözünürlükten bağımsızdır — büyütüldüğünde
   * bulanıklaşmaz, bu yüzden `AtlasCanvas` bunlara piksel tavanı UYGULAMAZ
   * (sayfadaki kullanılabilir genişliği doldurabilirler). "raster" (JPG/PNG/
   * GIF) kaynakların gerçek bir piksel tavanı vardır — `AtlasCanvas` bunları
   * kaynağın doğal çözünürlüğünün üzerine ASLA büyütmez (bkz. §5.4 render
   * boyutu kuralları).
   */
  format: "vector" | "raster";
  /** public/ köküne göre yol, ör. "/maps/turkiye/turkey-location-map.svg" */
  assetPath: string;
  license: MapLicense;
  /** MapFrame/AtlasCanvas tarafından otomatik render edilen atıf metni. */
  attribution: string;
  /** Provenance — Commons/NASA/USGS/... kaynak sayfası. */
  sourceUrl: string;
  /** Şimdilik yalnızca doğrusal enlem/boylam→piksel projeksiyonu destekleniyor (bkz. §3.4). */
  projection: "equirectangular";
  bounds: BaseMapBounds;
  /**
   * `<AtlasCanvas>`'ın viewBox'ı ve `<image>` render genişliği/yüksekliği —
   * kaynak dosyanın KENDİ viewBox birimiyle (mm, pt, piksel...) AYNI OLMAK
   * ZORUNDA DEĞİL; `<image>` SVG öğesi kaynağı bu boyuta göre ölçekler.
   * Aspect ratio (width/height oranı) kaynakla birebir aynı kalmalı, ama
   * mutlak sayı, overlay primitiflerinin (GeoNumberBadge yarıçapı, InfoCard
   * genişliği, font boyutları) tasarlandığı ~800-1600 birimlik aralığa göre
   * SEÇİLİR — kaynağın mm/pt gibi küçük native viewBox'ı (ör. 127×93.472)
   * doğrudan kullanılırsa overlay öğeleri haritadan büyük görünür.
   */
  pixelSize: { width: number; height: number };
  retrievedAt: string;
}

/**
 * Doğrulanmış kayıtlar. Yalnızca gerçek equirectangular projeksiyonu ve
 * belgelenmiş bounds'u doğrulanmış kaynaklar buraya girer (bkz. §3.4) —
 * Robinson/Miller gibi doğrusal olmayan projeksiyonlu kaynaklar (ör.
 * Continents.svg, dünya saat dilimi haritası) burada DEĞİL, ilgili konu
 * diyagram dosyasında şematik/sabit-piksel arka plan görseli olarak
 * kullanılır — bkz. COG-01 diyagram dosyasındaki not.
 */
export const BASE_MAPS: Record<string, BaseMapSource> = {
  "turkiye-blank": {
    id: "turkiye-blank",
    region: "turkiye",
    label: "Türkiye — konum haritası (etiketsiz)",
    variant: "blank",
    format: "vector",
    assetPath: "/maps/turkiye/turkey-location-map.svg",
    license: "CC-BY-SA-3.0",
    attribution: "© NordNordWest, Wikimedia Commons, CC BY-SA 3.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Turkey_location_map.svg",
    projection: "equirectangular",
    bounds: { latMax: 42.5, latMin: 35.5, lonMin: 25.4, lonMax: 45.0 },
    pixelSize: { width: 1579.4531, height: 677.31348 },
    retrievedAt: "2026-07-26",
  },
  "turkiye-relief": {
    id: "turkiye-relief",
    region: "turkiye",
    label: "Türkiye — rölyef/yükselti haritası",
    variant: "relief",
    format: "raster",
    assetPath: "/maps/turkiye/turkey-relief-location-map.jpg",
    license: "GFDL-1.2",
    attribution: "© NordNordWest / Uwe Dedering, Wikimedia Commons, GFDL 1.2",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Turkey_relief_location_map.jpg",
    projection: "equirectangular",
    bounds: { latMax: 42.5, latMin: 35.5, lonMin: 25.4, lonMax: 45.0 },
    pixelSize: { width: 1579.4531, height: 677.31348 },
    retrievedAt: "2026-07-26",
  },
  "dunya-blank": {
    id: "dunya-blank",
    region: "dunya",
    label: "Dünya — konum haritası (etiketsiz, siyasi sınırlı)",
    variant: "blank",
    format: "vector",
    assetPath: "/maps/dunya/world-location-map.svg",
    license: "public-domain",
    attribution: "© STyx, Wikimedia Commons, kamu malı",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:World_location_map.svg",
    projection: "equirectangular",
    bounds: { latMax: 90, latMin: -90, lonMin: -180, lonMax: 180 },
    pixelSize: { width: 800, height: 400 },
    retrievedAt: "2026-07-26",
  },
  "dunya-continents": {
    id: "dunya-continents",
    region: "dunya",
    label: "Dünya — kıta silüetleri (dilsiz)",
    variant: "blank",
    format: "vector",
    assetPath: "/maps/dunya/continents.svg",
    license: "public-domain",
    attribution: "© CIA World Factbook (JesperZedlitz aktarımı), Wikimedia Commons, kamu malı",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Continents.svg",
    projection: "equirectangular",
    bounds: { latMax: 90, latMin: -90, lonMin: -180, lonMax: 180 },
    // Kaynak SVG'nin native viewBox'ı 468×239 (pt); overlay ölçeği için 800×408.6'a büyütüldü (bkz. pixelSize dokümantasyonu) — aynı 1.958:1 oranı korunur.
    pixelSize: { width: 800, height: 408.6 },
    retrievedAt: "2026-07-26",
  },
  "marmara-blank": {
    id: "marmara-blank",
    region: "marmara",
    label: "Marmara Bölgesi — konum haritası (İstanbul ve Çanakkale Boğazları)",
    variant: "blank",
    format: "vector",
    assetPath: "/maps/marmara/marmara-region-location-map.svg",
    license: "CC-BY-SA-3.0",
    attribution: "© NordNordWest, Wikimedia Commons, CC BY-SA 3.0 / GFDL 1.2",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Marmara_Region_location_map.svg",
    projection: "equirectangular",
    bounds: { latMax: 42.5, latMin: 38.85, lonMin: 25.4, lonMax: 31.33333 },
    // Kaynak SVG'nin native viewBox'ı 127×93.472 (mm); overlay ölçeği için 1200×883.2'ye büyütüldü — aynı 1.359:1 oranı korunur.
    pixelSize: { width: 1200, height: 883.2 },
    retrievedAt: "2026-07-26",
  },
};

/**
 * Adlandırılmış atlas yüzeyleri — Atlas Teaching System V2 (bkz. §10).
 * `BASE_MAPS` zaten yüzey kaydının kendisi; bu sabitler yeni bir veri modeli
 * DEĞİL, sadece isimlendirilmiş, greplenebilir referans noktaları — bir konu
 * dosyası "hangi atlas yüzeyinde render ediyorum" sorusunu string anahtarla
 * değil, isimle cevaplasın diye. Her yorum satırı canlı bir "kullanan
 * konular" defteridir — bir konu bir yüzeyi kullanmaya başladığında/
 * bıraktığında burası güncellenir.
 */

/** Türkiye Fiziki Atlası — dış/iç kuvvet, su, iklim, ekonomi katmanlarının ortak yüzeyi. Kullanan: COG-02, COG-03 (ilk V2 örneği). */
export const TURKIYE_FIZIKI_ATLAS = BASE_MAPS["turkiye-relief"];
