# Atlas Teaching System (ATS) — Tarih & Coğrafya Ortak Harita-Öğretim Standardı

**Durum:** COG-01, TAR-10, **COG-03** ve **COG-04** — dördü de **Golden
Reference olarak dondu**, hiçbir koşulda değiştirilmez (COG-03 ve COG-04,
kullanıcının açık onayıyla, V2 pipeline'ının tamamından — koordinat
araştırması, atlas editörü yaklaşımıyla ikincil katman kararı,
typecheck/lint/test/build, gerçek tarayıcı ekran görüntüsü, 5 soruluk
editoryal inceleme — geçirilerek onaylandı). COG-02, 05..13 (10 konu) temel
ATS altyapısını (AtlasCanvas + BASE_MAPS) kullanacak şekilde daha önce
migrasyon geçirdi ama henüz V2 pipeline'ından geçmedi. Kalan konular §10'da
işaretlenen sırayla, **tek tek**, her biri bittiğinde kullanıcı onayı
beklenerek devam edecek — hiçbir konu otomatik olarak Golden Reference ilan
edilmez, toplu migrasyon yapılmaz.
**Kapsam:** `Tarih` (14 konu, TAR-01..14) ve `Coğrafya` (13 konu, COG-01..13).
**Yerini aldığı sistemler:** Premium Lesson Standard v3.2 (`atlas-map.tsx` —
MapLibre GL JS motoru) ve v1.2 (`cografya-map-utils.tsx` — elle çizilmiş
Türkiye anahatı). Karar gerekçesi ve migrasyon planı için bkz. §8.

---

## 1. Neden bu doküman var

Tarih/Coğrafya içerikleri zaten "Premium Lesson Standard" üstüne, üç nesil
harita altyapısıyla inşa edilmiş durumdaydı:

| Nesil | Dosya | Yaklaşım | Sorun |
|---|---|---|---|
| v1.2 | `cografya-map-utils.tsx` | Elle çizilmiş, düşük-poligon Türkiye SVG anahatı | Harita **yeniden çizilmiş** — kural ihlali |
| v3.1 | `real-map-utils.tsx` | Gerçek Wikimedia Commons harita görseli + SVG öğretim katmanı | Doğru yaklaşım ama **yalnızca Türkiye ölçeğine kilitli** (`TURKEY_MAP_BOUNDS` sabit) |
| v3.2 (güncel) | `atlas-map.tsx` | Canlı **MapLibre GL JS** motoru (OSM vektör + hillshade) | Harita **motoru** kullanıyor — kural ihlali; ~240KB istemci JS |

Karar (kullanıcı onayı, 2026-07-26): **tam migrasyon**. 27 konunun tamamı
MapLibre'den ve elle-çizilmiş anahattan çıkarılıp, v3.1'in doğru fikrini
(gerçek statik harita + SVG öğretim katmanı) çok-ölçekli hale getiren bu yeni
standarda (**ATS / "v4"**) geçirilecek.

v3.1'in bileşen sözlüğü (`MapFrame`, `MapSpotlight`, `GeoNumberBadge`,
`LeaderLine`, `InfoCard`, `GeoArrow`, `GeoFlowArrow`, `GeoRegionHighlight`,
`GeoSpreadZone`, `MapLayerLegend`) kullanıcının istediği "marker, ok, bölge
boyama, highlight" öğretici öğe setiyle zaten birebir örtüşüyor — ATS bunu
**korur ve genelleştirir**, sıfırdan icat etmez. Eklenen tek yeni öğe: zaman
çizgisi (`AtlasTimeline`, §5.11) — kural listesinde açıkça istenen ama v3.1'de
karşılığı olmayan tek öğe.

---

## 2. Temel ilkeler (kural setinden türetilmiş, bağlayıcı)

1. **Harita AI ile üretilmez, yeniden çizilmez.** Yalnızca gerçek, açık
   lisanslı, üçüncü taraf kaynaklardan alınmış harita görselleri kullanılır
   (raster veya lisanslı vektör/SVG — ama "biz çizdik" değil, "onlar çizdi, biz
   kullandık").
2. **Tek kaynak yasak.** ATS'nin base-map registry'si (§4) birden fazla
   sağlayıcıdan beslenir; aynı sağlayıcının haritasını her konuda kullanmak
   (bugünkü "hep aynı Türkiye SVG'si" durumu) kabul edilmez — konuya en uygun
   kaynak her seferinde ayrıca araştırılır (§3).
3. **Harita temiz kalır.** Açıklama metni haritanın üzerine yazılmaz.
   Haritanın üzerinde yalnızca marker/ok/bölge-boyama/ince leader-line kalır;
   asıl bilgi kartı haritanın **kenarında**, ayrı bir "atlas rayı"nda durur.
4. **Bir diyagram = bir fikir.** `overviewDiagram` (sayfa başı özet) ve sentez
   diyagramı (worked-question, "hepsi birleşince ne oluyor") bilinçli
   istisnadır; geri kalan her `LessonSection.diagram` tek bir kavramı öğretir.
5. **Ölçek konuya göre seçilir**, konuya göre değil harita göre. Bir konu
   Türkiye ölçeğinde başlayıp Marmara'ya zum yapabilir; bir başkası doğrudan
   Orta Asya veya Dünya ölçeğinde açılabilir. Ölçek zorlaması yok — "elimizde
   Türkiye haritası var, o zaman her konuyu Türkiye'ye sığdıralım" YASAK.
6. **Motor yok.** MapLibre, Leaflet, herhangi bir tile-server/WebGL kartografi
   motoru kullanılmaz. Tüm haritalar statik görsel (SVG/PNG/JPG), sunucu
   tarafında (RSC) render edilir; istemciye giden tek JS, varsa hover/focus
   CSS geçişleridir (`diagram-utils.ts`'teki `HOVER_HIGHLIGHT` deseni gibi).
7. **Atıf zorunlu ve otomatik.** Her `BaseMapSource` kaydı lisans + atıf
   metni taşır; `MapFrame` bunu otomatik render eder (bugünkü `AtlasMap`'in
   sağ-alt köşe atıf linki davranışının statik karşılığı) — yazar her konuda
   elle atıf yazmaz, unutma riski olmaz.
8. **RSC korunur.** `docs/architecture/KPSS_OS_Architecture_Final_v1.0.md`
   §"RSC ile sıfıra yakın istemci JS" ilkesi ATS ile güçlenir, zayıflamaz:
   MapLibre'nin `"use client"` + ~240KB paket yükü tamamen ortadan kalkar.

---

## 3. Kaynak araştırma protokolü

Her konu için harita seçimi şu sırayla yapılır ve **konu diyagram dosyasının
başında bir yorum bloğuyla belgelenir** (v3.1'in `real-map-utils.tsx`
başındaki atıf yorumu neyse, her ATS base-map kaydı da onu taşır — bkz. §4
`BaseMapSource.attribution`):

1. **Konunun coğrafi/tarihsel kapsamını belirle** → hangi ölçek gerekli?
   (§4 taksonomisinden seç: Türkiye / Marmara / Doğu Anadolu / Balkanlar /
   Orta Asya / Osmanlı / Dünya / özel.)
2. **Konu türüne göre kaynak ailesini seç:**

   | Konu türü | Öncelikli kaynaklar | Neden |
   |---|---|---|
   | Güncel siyasi/idari sınır (il, bölge, komşu ülke) | Wikimedia Commons ("location map" serisi, NordNordWest/TUBS damgalı) | Temiz, etiketsiz, tutarlı projeksiyonlu blank base map'ler |
   | Fiziki/topoğrafik/yükselti | Wikimedia Commons "relief location map", **NASA** (SRTM/Blue Marble), **USGS** (topoğrafik/sismik veri) | Gerçek yükselti/rölyef verisi, kamu malı lisans |
   | İklim/bitki örtüsü/uydu görüntüsü | **NASA** Worldview, **ESA** Sentinel/Copernicus | Gerçek uydu verisi, zaman serisi mevcut |
   | Tarihsel siyasi harita (Osmanlı sınırları, göç/istila rotaları, eski uygarlıklar) | **David Rumsey Map Collection**, **Library of Congress**, **OpenHistoricalMap** | Dönemin gerçek/gerçeğe en yakın kartografik kaydı; OHM zaman-damgalı sınır verisi sunar |
   | Genel dünya/kıta ölçeği fiziki/siyasi | **Natural Earth** (public domain vektör/raster paketleri) | Tutarlı, tüm ölçeklerde (1:10m/1:50m/1:110m) hazır, atıf gerektirmez |
   | Deprem/afet/doğal olay | **USGS**, **NASA** | Otoriter, güncel, kamu malı |

3. **En az iki aday kaynağı karşılaştır** (aynı bölge, farklı sağlayıcı) —
   çözünürlük, projeksiyon netliği, etiket kalabalığı (tercihen etiketsiz/az
   etiketli "blank" versiyon — etiketler bizim katmanımızdan gelir, v3.1
   ilkesi §"Harita temiz kalır" burada da geçerli), lisans uyumluluğu.
4. **Projeksiyonu doğrula.** ATS'nin koordinat dönüşümü (§5.2) doğrusal
   enlem/boylam → piksel varsayar (equirectangular / plate carrée). Kaynak
   haritanın projeksiyonu bu değilse (ör. Natural Earth'ün varsayılan
   Robinson/Winkel Tripel dünya haritaları), **ya** equirectangular varyantı
   aranır **ya da** o harita için özel bir `project` fonksiyonu yazılır
   (bkz. §5.2 "özel projektör" notu) — sessizce yanlış konumlandırma riski
   asla göze alınmaz.
5. **Lisansı ve atıf metnini kaydet** → `BaseMapSource` kaydına gir (§4).
6. **Seçimi ve elenen alternatifleri konu diyagram dosyasının başına 3-5
   satırlık yorumla yaz** (v3.1'deki `real-map-utils.tsx` §1-34 yorumu
   modelinde) — sonraki kişi neden bu haritanın seçildiğini görebilsin.

Bu protokol **konu bazında elle yürütülen bir araştırma adımıdır**, otomatik
değildir — ATS'nin kod tarafı (bu doküman + §5-6'daki kit) yalnızca seçilen
haritayı doğru şekilde barındırmak/projekte etmek/atıflandırmak için altyapı
sağlar.

---

## 4. Ölçek/bölge taksonomisi ve base-map registry

ATS, tek bir `TURKEY_MAP_BOUNDS` sabiti yerine **genişletilebilir bir
registry** kullanır: `src/app/(app)/notlar/lesson/diagrams/atlas/base-maps.ts`.

```ts
export type MapRegionId =
  | "turkiye" | "marmara" | "dogu-anadolu" | "guneydogu-anadolu"
  | "balkanlar" | "orta-asya" | "osmanli-en-genis" | "kafkaslar"
  | "dunya" | string; // yeni bölge eklemek registry'e yeni id eklemek kadar kolay

export type MapLicense =
  | "CC-BY-SA-3.0" | "CC-BY-SA-4.0" | "CC-BY-4.0" | "GFDL-1.2"
  | "public-domain" | "ODbL-1.0";

export interface BaseMapSource {
  id: string;                    // ör. "turkey-location-blank-nordnordwest"
  region: MapRegionId;
  label: string;                 // UI'da / yorumlarda görünen ad
  variant: "blank" | "relief" | "satellite" | "historical-political" | "physical";
  assetPath: string;             // /public/maps/<region>/<dosya>
  license: MapLicense;
  attribution: string;           // MapFrame'in otomatik render ettiği metin
  sourceUrl: string;             // provenance — Commons/NASA/USGS/... sayfası
  projection: "equirectangular"; // bounds doğrusal projeksiyon varsayar (bkz. §3.4)
  bounds: { latMax: number; latMin: number; lonMin: number; lonMax: number };
  pixelSize: { width: number; height: number };
  retrievedAt: string;           // "2026-07-26" — lisans/URL değişebilir, iz bırak
}
```

Bugün elimizde **doğrulanmış, gerçek** iki kayıt var (v3.1'den taşınan,
zaten `public/maps/` içinde mevcut):

- `turkey-location-blank` — Wikimedia Commons, NordNordWest, CC BY-SA 3.0,
  bounds 42.5°K–35.5°K / 25.4°D–45.0°D.
- `turkey-relief` — Wikimedia Commons, NordNordWest + Uwe Dedering, GFDL 1.2,
  aynı bounds.

Bu ikisi `atlas/base-maps.ts` iskeletine önceden girildi (§7). **Marmara,
Doğu Anadolu, Balkanlar, Orta Asya, Osmanlı-en-geniş-sınır, Dünya** için
kayıtlar bilinçli olarak **boş bırakıldı** — bunları şimdiden uydurmak §3
protokolünü (gerçek araştırma) atlamak anlamına gelir. Her pilot konu
yeniden inşa edilirken, o konu için gereken bölge registry'e §3 protokolüyle
araştırılıp eklenir.

---

## 5. Öğretim katmanı bileşen API'si

Dizin: `src/app/(app)/notlar/lesson/diagrams/atlas/`

### 5.1 `AtlasCanvas` (yeni — kapsayıcı, render-prop)

v3.1'de her overlay bileşeni `projectLatLon`'u global `TURKEY_MAP_BOUNDS`'a
karşı çağırıyordu — çok-ölçekli sistemde bu ya prop-drilling'e (`bounds` her
bileşene tek tek geçirilir) ya da React Context'e ihtiyaç duyar. **Context
bilinçli olarak tercih edilmedi**: `Context.Provider` yalnızca Client
Component'lerde render edilebilir (RSC kısıtı) — bu da tüm harita ağacını
`"use client"` yapardı, yani MapLibre'den kurtulurken kaçındığımız istemci-JS
yükünü başka bir yoldan geri getirirdi. Bunun yerine `AtlasCanvas`,
**render-prop (children-as-function)** deseniyle `project` fonksiyonunu
doğrudan geçirir — ağaç tamamen sunucu bileşeni olarak kalır:

```tsx
<AtlasCanvas baseMap={BASE_MAPS["marmara-blank"]} title="Marmara cephesi">
  {(project) => (
    <>
      <MapSpotlight project={project} focus={[...]}>...</MapSpotlight>
      <GeoNumberBadge project={project} lat={40.98} lon={28.82} number={1} color={TEACH_PRIMARY} />
      <LeaderLine project={project} from={{ lat: 40.98, lon: 28.82 }} to={{ x: 520, y: 60 }} color={TEACH_PRIMARY} />
      <InfoCard x={520} y={40} number={1} title="…" text="…" color={TEACH_PRIMARY} />
    </>
  )}
</AtlasCanvas>
```

`AtlasCanvas`, base map görselini (`<image>`), `viewBox`'ı ve atıf metnini
otomatik render eder (eski `MapFrame` + `RealTurkeyBlankBase`/
`RealTurkeyReliefBase`'in birleşimi, artık bölgeye göre parametrik) ve
`children` fonksiyonuna o haritanın `bounds`/`pixelSize`'ından türetilmiş
`project` fonksiyonunu verir.

### 5.2 Projeksiyon

`projection.ts`:

```ts
export type Projector = (lat: number, lon: number) => { x: number; y: number };

export function createProjector(bounds: BaseMapSource["bounds"], pixelSize: BaseMapSource["pixelSize"]): Projector {
  const { latMax, latMin, lonMin, lonMax } = bounds;
  return (lat, lon) => ({
    x: ((lon - lonMin) / (lonMax - lonMin)) * pixelSize.width,
    y: ((latMax - lat) / (latMax - latMin)) * pixelSize.height,
  });
}
```

**Özel projektör notu (§3.4):** equirectangular olmayan bir kaynak
zorunluysa (ör. bazı tarihi haritalar kendi projeksiyonuyla gelir), o konuya
özel bir `project` fonksiyonu elle yazılır ve `AtlasCanvas`'a
`createProjector` yerine doğrudan geçirilir — bu istisnai ve nadir olmalı;
`BaseMapSource.projection` alanı bu durumda `"equirectangular"` dışı bir
değer taşımaz (tip bunu şimdilik zorlamıyor, konu diyagram dosyasında yorumla
belgelenir).

### 5.3 Öğretim primitifleri (v3.1'den genelleştirilmiş, davranış aynı)

`overlays.tsx` — hepsi açık bir `project: Projector` prop'u alır (context
yerine, bkz. §5.1), böylece imzalar v3.1'e göre yalnızca bir prop daha
fazla taşır, davranış birebir aynı kalır:

- `MapFrame` — başlık şeridi + atıf (artık `AtlasCanvas` içine taşındı, ayrı
  export olarak da kalır — sade tek-görsel kullanım için).
- `MapSpotlight` — odak dışı %30-40 opaklık.
- `GeoNumberBadge` — numaralı marker (haritanın üzerinde kalan tek metin
  dışı öğe).
- `LeaderLine` — harita → kenar kart ince bağlantı çizgisi.
- `InfoCard` — 16-18px foreignObject HTML kart, harita kenarında.
- `GeoArrow` — düz ok (kısa/kesin yön: cephe hattı, akarsu).
- `GeoFlowArrow` — kavisli ok (göç, ilerleyiş, akış hissi).
- `GeoRegionHighlight` — yarı saydam bölge boyama (kontrol/işgal alanı).
- `GeoSpreadZone` — radyal yayılma lekesi (deprem etkisi, göç yayılımı).
- `MapLayerLegend` — sentez diyagramlarına özel katman lejantı.

### 5.4 Font boyutu

Kullanıcı isteği "büyük okunabilir yazılar" doğrultusunda, mevcut
`InfoCard`'ın 15-17px aralığı ATS'te **alt sınır** olarak sabitlenir, üst
sınır 18px'e çekilir: kart başlığı `18px/font-semibold`, gövde metni
`16px/leading-snug`, `MapLayerLegend` satırı `16px/font-medium`. (Genel
Lesson Standard'daki `text-sm` gövde/`text-base` bölüm başlığı ile
kıyaslandığında atlas kartları kasıtlı olarak daha büyük — harita yanında
okunacak kısa, yoğun bilgi olduğu için.)

### 5.5 `AtlasTimeline` (yeni bileşen)

Kural setinde açıkça istenen ama v3.1'de karşılığı olmayan tek öğe: "zaman
çizgisi". Harita-dışı, yatay HTML şerit — bir konunun kronolojik omurgasını
(ör. Kurtuluş Savaşı muharebeler sırası, Osmanlı duraklama-gerileme padişah
sırası) haritadan bağımsız ama aynı görsel dilde (aynı renk/tipografi
token'ları) gösterir. Harita üzerindeki `GeoNumberBadge` sırası ile
`AtlasTimeline`'daki sıra numaraları **eşleşir** — mekân (harita) ve zaman
(timeline) aynı numaralandırmayla birbirine bağlanır.

```tsx
<AtlasTimeline
  items={[
    { number: 1, label: "I. İnönü", date: "Ocak 1921" },
    { number: 2, label: "II. İnönü", date: "Mart-Nisan 1921" },
    { number: 3, label: "Sakarya", date: "Ağustos-Eylül 1921" },
  ]}
  color={TEACH_PRIMARY}
/>
```

Sentez/`overviewDiagram` kullanımında harita + timeline **yan yana veya alt
alta** aynı `LessonSection`/`overviewDiagram` içinde birlikte kullanılabilir
(bugünkü "master timeline map" pratiğinin ayrıştırılmış, temiz hâli — önceden
zaman bilgisi haritaya gömülüydü, artık kendi şeridinde).

---

## 6. Dosya/dizin yapısı

```
public/maps/
  turkiye/            (mevcut 2 dosya buraya taşınır)
  marmara/             ) araştırıldıkça
  dogu-anadolu/         ) doldurulacak
  balkanlar/            ) — her biri kendi
  orta-asya/            ) klasöründe, birden
  osmanli/              ) fazla kaynaktan
  dunya/               )

src/app/(app)/notlar/lesson/diagrams/atlas/
  base-maps.ts          — BaseMapSource registry (§4)
  projection.ts         — createProjector, context, hook (§5.2)
  overlays.tsx          — MapFrame, MapSpotlight, GeoNumberBadge, LeaderLine,
                           InfoCard, GeoArrow, GeoFlowArrow, GeoRegionHighlight,
                           GeoSpreadZone, MapLayerLegend, AtlasCanvas (§5.1, 5.3)
  timeline.tsx           — AtlasTimeline (§5.5)
  index.ts               — barrel export (tek import noktası)

src/app/(app)/notlar/lesson/diagrams/
  <slug>-diagrams.tsx    — konu diyagramları, artık `./atlas` barrel'ından
                           import eder; eski `atlas-map(-lazy)`, `real-map-utils`,
                           `cografya-map-utils` importları migrasyon
                           tamamlanınca konu bazında silinir (§8)
```

`docs/content/<subject>/<TOPIC-ID>.md` (ham not/markdown katmanı) **değişmez**
— ATS yalnızca zengin ders (`LessonContent`/diyagram) katmanını etkiler.

---

## 7. Kit (tarihsel not)

Aşağıdaki dosyalar bu dokümanın ilk sürümünde iskelet olarak kuruldu, o
zamandan beri gerçek konularca kullanılıyor (artık "iskelet" değil, canlı
altyapı):

- `atlas/base-maps.ts` — `BaseMapSource` tipi + gerçek Türkiye/Dünya/Marmara kayıtları.
- `atlas/projection.ts` — `createProjector` (render-prop deseni, context yok — bkz. §5.1).
- `atlas/overlays.tsx` — v3.1'den genelleştirilmiş primitifler + `AtlasCanvas`.
- `atlas/timeline.tsx` — `AtlasTimeline`.
- `atlas/turkey-border.ts` — gerçek Türkiye sınır verisi (COG-01).
- `atlas/turkey-mountain-bands.ts` — paylaşılan dağ/plato bantları (V2, §10).
- `atlas/index.ts` — barrel export.

## 8. Migrasyon durumu (güncel — bu bölüm önceden statik bir plandı, artık gerçek durumu yansıtır)

Kapsam kararı hâlâ geçerli: **tam migrasyon** — MapLibre (v3.2) ve elle-çizilmiş
anahat (v1.2) tamamen kaldırıldı; `atlas-map.tsx`, `atlas-map-lazy.tsx`,
`real-map-utils.tsx`, `cografya-map-utils.tsx` dosyalarının artık hiçbir
içe aktarıcısı yok (Faz 3 temizliği — bu dosyaların silinmesi ve
`maplibre-gl` bağımlılığının kaldırılması — kod referansı açısından güvenli,
ama bu turda yapılmadı).

**Golden Reference (frozen, asla değiştirilmez):**
- `COG-01-turkiyenin-cografi-konumu` — çok-ölçekli (Türkiye/Marmara/Dünya) pilot.
- `TAR-10-kurtulus-savasi-muharebeler` — tarihsel kampanya haritası pilotu (`HistoricalCampaignMap`).
- `COG-03-dis-kuvvetler-yer-sekilleri` — **Atlas Teaching System V2'nin ilk
  tam örneği**, kullanıcı onayıyla dondu (bkz. §10 ve §10.5.1). Türkiye
  Fiziki Atlası üzerinde tam öğretim ilerlemesi (akarsu aşındırma/biriktirme,
  dağ, plato, karst, rüzgâr, buzul, peribacaları) + ikincil katman kuralının
  ilk uygulanmış örneği (Rüzgâr/Buzul/Peribacaları diyagramlarında önceki
  bölümlerin dağ/plato bantları düşük opaklıkla arka planda) + sentez.
- `COG-04-turkiyenin-su-varligi` — V2 pipeline'ından geçen ikinci konu,
  kullanıcı onayıyla dondu. Gerçek hata düzeltmesi (Marmara havzası eksikti,
  content ile harita tutarsızdı) + yeni katman (Göllerin 5 oluşum tipine
  gerçek temsilci: İznik/Meke/Salda/Tortum/Atatürk Barajı) + ikincil katman
  denemesinin dürüstçe geri alınması (Kızılırmak'a eklenen Karadeniz havza
  bandı ekran görüntüsünde mesajı güçlendirmediği görülüp kaldırıldı) —
  kural #5'in ("güçlendirmiyorsa ekleme") gerçek bir uygulaması.

**Temel ATS altyapısını kullanan, henüz V2 pipeline'ından (§10.5.2) geçmemiş
konular:**
COG-02, COG-05..13 — hepsi `BASE_MAPS["turkiye-relief"]` üzerinde render
ediyor (yani "aynı atlas" ilkesi resim düzeyinde zaten sağlanıyor), ama
kendi coğrafi verilerini (fay hattı, akarsu rotası, bölge sınırı) hâlâ
kendi dosyalarında ayrı ayrı tutuyor ve henüz ikincil katman kuralına göre
gözden geçirilmedi — bkz. §10'daki paylaşılan katman listesi ve bilinen
tekrar örnekleri. Her biri, COG-03/COG-04'te izlenen aynı pipeline ile, tek
tek ve kullanıcı onayı beklenerek işlenecek.

**Tarih tarafı:** TAR-09 neredeyse TAR-10 kalitesinde (fiilen ikinci bir
pilot, dokümante edilmemiş); TAR-04/TAR-08 kısmen geçiş yapmış; kalan 8
Tarih konusu (TAR-01,05,06,07,11,12,13,14) henüz hiç ATS'ye geçmedi —
birkaçı ("harita ihtiyacı düşük") zaten haritasız kalabilir.

**Sıradaki iş** (COG-04 dondurulduktan sonra): **COG-02** (İç Kuvvetler) —
Türkiye Fiziki Atlası'nın Katman 1'i, COG-03/04'ten (Katman 2/3) kronolojik
olarak önce gelen tek konu, henüz V2 pipeline'ından geçmedi. Ayrıca bilinen
bir tekrar sorunu (KAF/DAF fay hattı verisi COG-13'te de ayrıca tanımlı)
barındırıyor — bkz. §10.3.

---

## 9. Açık kalan kararlar

- `AtlasTimeline` harita ile aynı `LessonSection` içinde nasıl
  yerleşecek (yan yana grid mi, alt alta mi) — TAR-10 pilotunda kullanıldı,
  ama genel bir yerleşim kuralı olarak henüz resmileşmedi.
- Genel Lesson Standard tipografisinin (hero/section title) büyütülmesi bu
  dokümanın kapsamı dışında tutuldu — yalnızca atlas kartları büyütüldü
  (§5.4); istenirse ayrı bir karar/iş olarak ele alınmalı.
- 27 alt-bölüm (Ege Bölümü, GAP, KOP, DAP, DOKAP, ZBK vb.) sınır verisi henüz
  araştırılmadı — bkz. §10, gerektiğinde §3 protokolüyle yapılacak.

---

## 10. V2 — Atlas Yüzeyleri, Paylaşılan Coğrafi Katmanlar ve Öğretim İlerlemesi

Referans: kullanıcının paylaştığı fiziki-ekonomik Türkiye atlası fotoğrafları
(`docs/reference-atlas/*.jpeg`). Atlas'ın kopyalanan yanı yok — çıkarılan
yalnızca editoryal ilke: **tek bir yüzey, yıl boyunca tekrar tekrar
ziyaret edilir, her ziyarette bir bilgi katmanı daha ekler**, sembol/renk
kodu her yerde aynı anlama gelir, ve harita hiçbir zaman yeniden çerçevelenip
öğrencinin mekân hafızasını bozmaz.

Öncelik sırası — **atlas yüzeyi → paylaşılan coğrafi katman → sembol
sözlüğü → derse özel açıklama** — kod paylaşımı değil, **öğrenme
ilerlemesi** birincil tasarım birimidir.

### 10.1 Atlas yüzeyleri (temel, çoğunlukla editoryal)

`BASE_MAPS` (`atlas/base-maps.ts`) zaten yüzey kaydının kendisi. Eksik olan,
adlandırılmış, greplenebilir bir kimlikti — eklendi:

```ts
export const TURKIYE_FIZIKI_ATLAS = BASE_MAPS["turkiye-relief"];
```

Doğrulanmış gerçek: **COG-02..13'ün tamamı zaten `turkiye-relief` üzerinde,
özel bir `viewWindow` kırpması olmadan render ediyor** — yani "aynı atlas"
ilkesi resim/çerçeve düzeyinde zaten sağlanmış durumdaydı, yalnızca adı
yoktu. Marmara/Siyasi/Dünya yüzeyleri bugün neredeyse yalnızca (frozen)
COG-01'e özel; ikinci bir konu bunlardan birini benimsediğinde aynı
adlandırma + öğretim-ilerlemesi şablonu oraya da uygulanır.

### 10.2 Öğretim ilerlemesi şablonu (her atlas yüzeyi için zorunlu)

Her yüzey için açıkça cevaplanır:
1. **Gerçek Atlas** — hiçbir katman eklenmeden önce yüzey neye benziyor?
2. **Katman 1, 2, 3…** — hangi konu tanıtıyor, ne YENİ görünüyor, ne
   BİLİNÇLİ OLARAK henüz gizli (altyapıda var ama bu konuda render
   edilmiyor çünkü öğrenci bağlamı henüz kazanmadı)?
3. **Atlas Özeti** — birikmiş her şeyi yeniden çerçeveleyen konu.
4. *(opsiyonel)* **Uygulamalı geri-dönüş** — daha sonraki bir konunun,
   yeni bir "reveal" değil, önceki katmanlara bilinçli bir geri-çağırma
   yaptığı adım.

**Türkiye Fiziki Atlası için işlenmiş sıra** (12 konunun tamamı, COG-02..13
— mevcut dosya numaralandırması zaten bu pedagojik sırayı yansıtıyordu,
burada yalnızca açıkça yazıldı):

| Adım | Konu | Yeni | Bilinçli gizli |
|---|---|---|---|
| Gerçek Atlas | (yüzey) | çıplak rölyef | her şey |
| Katman 1 | COG-02 İç Kuvvetler | fay hatları, volkanik zirveler | yer şekilleri, su, iklim, nüfus, ekonomi, bölgeler |
| Katman 2 | COG-03 Dış Kuvvetler/Yer Şekilleri | dağ, plato, karst, akarsu şekilleri, rüzgâr, buzul, peribacaları | su ağı, iklim, nüfus, ekonomi, bölgeler |
| Katman 3 | COG-04 Su Varlığı | akarsu/göl ağı | iklim, nüfus, ekonomi, bölgeler |
| Katman 4 | COG-05 İklim/Bitki Örtüsü | iklim kuşakları | nüfus, ekonomi, bölgeler |
| Katman 5 | COG-06/07 Nüfus/Yerleşme-Göç | yerleşim yoğunluğu | ekonomi detayları, bölgeler |
| Katman 6 | COG-08 Tarım/Hayvancılık | tarım/hayvancılık bölgeleri | maden/enerji/sanayi, ulaşım, bölgeler |
| Katman 7 | COG-09 Maden/Enerji | maden/HES noktaları (Katman 3'ün akarsuyunu bilinçli tekrar gösterebilir) | sanayi, ulaşım, bölgeler |
| Katman 8 | COG-10 Sanayi | sanayi bölgeleri | ulaşım, bölgeler |
| Katman 9 | COG-11 Ulaşım/Ticaret/Turizm | liman/havalimanı ağı | bölgeler |
| **Atlas Özeti** | **COG-12 Coğrafi Bölgeler** | 7 bölge sınırı — her şeyi yeniden çerçeveler | — |
| Uygulamalı geri-dönüş | COG-13 Doğal Afetler/Çevre | Katman 1+2+4 bir arada, afet bağlamında | — |

**En önemli kural:** `atlas/turkey-regions.ts` (henüz çıkarılmadı, COG-12'de
lokal) gibi bölge-sınırı verisi teknik olarak her zaman içe aktarılabilir
olsa bile, **COG-12'den önce hiçbir konu bunu render etmemeli** — bölge
sınırları bilinçli bir gecikme, altyapı kısıtı değil.

### 10.3 Paylaşılan coğrafi katmanlar — bilinen tekrar örnekleri (henüz tamamı çıkarılmadı)

`atlas/turkey-mountain-bands.ts` COG-03'ten çıkarıldı (bu turda). Aynı desen
gerektiren, henüz yapılmamış tekrarlar (§10.5'teki gibi tek seferde bir
konu ilkesiyle ilerlenecek):
- `KAF_LINE`/`DAF_LINE` fay hattı verisi COG-02 **ve** COG-13'te ayrı ayrı
  tanımlı (COG-13'ün kendi yorumu bunu "COG-02'deki FaultLine ile aynı
  desen" diye zaten işaretliyor).
- 7 bölge poligonu COG-12'de kanonik, COG-04'te neredeyse birebir kopya.
- Akarsu rotaları (Kızılırmak/Fırat/Dicle) yalnızca COG-04'te.

### 10.4 Sembol sözlüğü (en küçük katman, spekülatif değil)

Bugün tek gerçek tekrar: zirve/volkan üçgen marker'ı COG-02 (`VolcanoMarker`)
ve COG-03'te (`PeakMarker`) ayrı ayrı yazılı — COG-03'ün kendi yorumu bunu
zaten "COG-02'deki VolcanoMarker ile aynı görsel dil" diye işaretliyor.
Daha geniş bir maden/liman/havalimanı ikon kataloğu **henüz kurulmadı** —
gerçek bir konu bu kategoriyi gerektirdiğinde, spekülatif olarak değil.

### 10.5.1 İkincil katman kuralı (değişmez editoryal standart)

COG-03 üzerinde uygulanıp onaylandı (Rüzgâr Şekilleri/Karapınar ve Peribacaları/
Kapadokya diyagramlarına Bölüm 6'nın İç Anadolu platosu bandı, Buzul Şekilleri/
Kaçkar diyagramına Bölüm 4'ün Kuzey Anadolu Dağları bandı, opacity 0.1 ile
eklendi — bkz. `RuzgarSekilleriMapDiagram`, `BuzulSekilleriMapDiagram`,
`PeribacalariMapDiagram`). Bu, **client-side katman geçişi/animasyon/
interaktif atlas DEĞİL** — istisnasız statik render kalır. Her yeni/düzenlenen
konu, her diyagram için şu sırayla değerlendirilir:

1. **Önce yeni konu kendi başına anlatılır** — diyagramın birincil mesajı,
   o dersin/bölümün kendi yeni bilgisidir.
2. **Daha önce öğretilmiş atlas katmanlarından yalnızca yeni bilgiyi
   gerçekten güçlendirenler**, çok düşük opaklıkla (örn. `opacity={0.1}`,
   aynı `GeoRegionHighlight`/benzeri primitifle, TEKRAR ÇİZİLMEDEN — mevcut
   paylaşılan katman verisinden) ikincil katman olarak eklenebilir.
3. **Henüz öğretilmemiş hiçbir katman önden gösterilmez** — bir bant/nokta,
   ancak onu tanıtan bölüm bu konuda (veya önceki bir konuda) gerçekten
   geçmişse ikincil katman olarak kullanılabilir; sıralama kontrolü şart.
4. **İkincil katman hiçbir zaman ana odağı çalmaz** — birincil rozet/marker/
   vurgu görsel olarak baskın kalır; lejanta ayrı bir satır açılmaz (bu,
   "önceki diyagramın birebir kopyası" hissi yaratır, istenmez) — katman
   yalnızca sessiz bir mekânsal tanıma ipucudur.
5. **Bu karar her diyagram için ayrı ayrı, editoryal olarak verilir —
   otomatik/zorunlu değildir.** Bir konudaki her yeni diyagrama ikincil
   katman eklemek ZORUNLU değil; güçlendirmiyorsa eklenmez.

Bu, Atlas Teaching System V2'nin **değişmez standardıdır** — bundan sonraki
her COG ve TAR konusunda bu kurala göre karar verilir.

### 10.5.2 Çalışma şekli (zorunlu, tek seferde bir konu)

Yeni/düzenlenen her konu için, kodlamadan ÖNCE:
1. Hangi atlas yüzeyi kullanılacak — §10.1.
2. Hangi paylaşılan katmanlar tekrar kullanılacak — §10.3.
3. Hangi yeni katman gerekiyor, gerçek konumu ne (uydurma yok) — §3 protokolü.
4. §10.2 şablonuna göre bu konunun öğretim ilerlemesi ne, ne bilinçli
   olarak gizli kalıyor.
5. Her yeni diyagram için §10.5.1'deki ikincil katman kuralını uygula —
   hangi diyagramlara hangi ikincil katman ekleniyor/eklenmiyor, neden.

Sonra: diyagramları inşa et → typecheck/lint/test/build → **gerçek tarayıcı
ekran görüntüsü** → editoryal inceleme (bkz. aşağıdaki 5 soru) → gerçek
kompozisyon sorunlarını düzelt → konuyu dondur. Bir sonraki konuya ancak
bundan sonra geçilir — toplu migrasyon yok.

**Editoryal inceleme, her diyagram için:** (1) öğrencinin gözü ilk saniyede
neyi fark etmeli, (2) sayfayı kapattıktan sonra ne hatırlamalı, (3) her
görsel öğe hafızaya katkı sağlıyor mu, (4) kaldırılması gereken dekoratif
bir şey var mı, (5) bu sayfa basılı bir eğitim atlasında kabul edilir miydi.
Teknik olarak doğru ama bu soruları geçemeyen bir diyagram bitmiş sayılmaz.
