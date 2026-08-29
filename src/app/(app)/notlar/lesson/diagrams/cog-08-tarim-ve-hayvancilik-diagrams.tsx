import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge, GeoRegionHighlight } from "./atlas";

/**
 * COG-08 Türkiye'de Tarım ve Hayvancılık — Atlas Teaching System'e geçiş
 * (25 konu dönüşüm pipeline'ının 7. konusu). v1.2'nin elle çizilmiş
 * Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Ürün-bölge eşleştirmesi doğrudan
 * Türkiye coğrafyasına bağlı (Editorial Guidelines §6: harita bağımlılığı
 * "Evet") — gerçek Türkiye rölyef haritası (`turkiye-relief`) kullanıldı.
 * Karadeniz/Ege/Akdeniz/İç Anadolu/Doğu Anadolu/Marmara kutuları önceki
 * konularla (COG-03/04/05/06/07) aynı gerçek fiziki sınırları paylaşır.
 * Rize, Giresun/Ordu ve Anamur gerçek nokta koordinatlarıdır.
 *
 * Tarım faktörleri, muz-turunçgiller, sulama keşfi ve büyükbaş-küçükbaş
 * karşılaştırması coğrafi konuma bağlı olmadığı için yapısal SVG olarak
 * kalır.
 */

/** Karadeniz kıyı şeridi — çay/fındık, büyükbaş (otlak). Önceki konularla aynı gerçek sınır. */
const KARADENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 26.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];

/** Ege kıyısı — zeytin/incir/üzüm, kümes. */
const EGE_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.0, lon: 26.0 },
  { lat: 40.0, lon: 28.5 },
  { lat: 36.5, lon: 28.5 },
  { lat: 36.5, lon: 26.0 },
];

/** Akdeniz kıyısı — turunçgiller. */
const AKDENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 37.6, lon: 29.0 },
  { lat: 37.6, lon: 36.3 },
  { lat: 36.0, lon: 36.3 },
  { lat: 36.0, lon: 29.0 },
];

/** İç Anadolu Platosu — buğday, küçükbaş (bozkır). */
const IC_ANADOLU_PLATO: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 31.0 },
  { lat: 40.5, lon: 36.0 },
  { lat: 37.5, lon: 36.0 },
  { lat: 37.5, lon: 31.0 },
];

/** Doğu Anadolu Platosu — büyükbaş + küçükbaş (mera/bozkır karışık). */
const DOGU_ANADOLU_PLATO: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 38.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 37.5, lon: 44.0 },
  { lat: 37.5, lon: 38.0 },
];

/** Marmara — kümes hayvancılığı (tüketime yakın). */
const MARMARA_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.5, lon: 26.0 },
  { lat: 41.5, lon: 30.5 },
  { lat: 40.0, lon: 30.5 },
  { lat: 40.0, lon: 26.0 },
];

/** Çukurova + GAP — pamuk (sıcak + sulama). Gerçek yaklaşık bölge. */
const PAMUK_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 38.2, lon: 34.5 },
  { lat: 38.2, lon: 40.5 },
  { lat: 36.5, lon: 40.5 },
  { lat: 36.5, lon: 34.5 },
];

const RIZE = { lat: 41.02, lon: 40.52 };
const GIRESUN_ORDU = { lat: 40.95, lon: 38.1 };
const ANAMUR = { lat: 36.08, lon: 32.83 };

/** 0 — Sayfa geneli: başlıca ürün ve hayvancılık bölgeleri. */
export function TarimOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İklim çeşitliliği → ürün çeşitliliği; her ürün kendi bölgesinde okunur"
      kind="overview"
      legend={[
        { label: "çay/fındık — Karadeniz", color: TEACH_SUCCESS },
        { label: "buğday — İç Anadolu", color: TEACH_PRIMARY },
        { label: "pamuk/turunçgiller/zeytin — Ege/Akdeniz/GAP", color: TEACH_WARNING },
        { label: "büyükbaş — Doğu Anadolu", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.28} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_PRIMARY} opacity={0.22} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_DANGER} opacity={0.2} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Tarımı etkileyen faktörler (kavramsal, harita değil, değişmedi). */
export function TarimFaktorleriDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tarımı etkileyen faktörler">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Doğal → iklim, toprak, su, eğim
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">insan dışı koşullar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Beşerî → sulama, gübre, makine, tohum
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">sera/sulama iklimin sınırını aşabilir</text>
    </svg>
  );
}

/** 2 — Discovery: Çay ve fındık aynı kıyıda neden ayrışır? */
export function CayFindikMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Aynı kıyı, iki farklı ürün: yağış miktarı ayırt eder"
      kind="overview"
      legend={[
        { number: 1, label: "Rize — çay (en bol yağış)", color: TEACH_DANGER },
        { number: 2, label: "Giresun/Ordu — fındık", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.24} />
          <GeoNumberBadge project={project} {...RIZE} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...GIRESUN_ORDU} number={2} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Akdeniz iklimi ürünleri haritası. */
export function AkdenizUrunleriMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Akdeniz iklimi ürünleri: zeytin, turunçgiller, muz"
      kind="overview"
      legend={[
        { label: "Ege: zeytin, incir, üzüm", color: TEACH_WARNING },
        { label: "Akdeniz: turunçgiller", color: TEACH_WARNING },
        { number: 1, label: "Anamur — muz (en ılık kış)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoNumberBadge project={project} {...ANAMUR} number={1} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Muz vs turunçgiller (kavramsal, harita değil, değişmedi). */
export function MuzVsTuruncgillerTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Muz ve turunçgiller farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Muz → EN ILIK kışı ister (dar alan)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">yalnızca Anamur çevresi</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Turunçgiller → ılık kış (geniş alan)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">tüm Akdeniz kıyısı</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ikisi de Akdeniz ama muz daha sıcak ister</text>
    </svg>
  );
}

/** 5 — Pamuk vs buğday bölgeleri haritası. */
export function PamukVsBugdayMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Pamuk (sıcak+sulama) vs buğday (karasal, az su)"
      kind="overview"
      legend={[
        { label: "Buğday — İç Anadolu (karasal, az su)", color: TEACH_PRIMARY },
        { label: "Pamuk — Çukurova/GAP/Ege (sıcak+sulama)", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_PRIMARY} opacity={0.3} />
          <GeoRegionHighlight project={project} points={PAMUK_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.3} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Sulama iklimin sınırını nasıl aşar? (kavramsal, harita değil, değişmedi). */
export function SulamaDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sulamanın etkisi keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">GAP kurak bir bölge — pamuk burada nasıl yetişir?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          sulama projesi devreye girer
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          doğal su eksikliği aşılır
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>yalnız doğal iklim belirler demek yanlıştır</text>
    </svg>
  );
}

/** 7 — Hayvancılık türleri haritası. */
export function HayvancilikMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Hayvancılık türü, bitki örtüsüne göre bölge değiştirir"
      kind="overview"
      legend={[
        { label: "büyükbaş — Karadeniz/Doğu Anadolu (otlak)", color: TEACH_SUCCESS },
        { label: "küçükbaş — İç/Doğu Anadolu (bozkır)", color: TEACH_WARNING },
        { label: "kümes — Marmara/Ege (tüketime yakın)", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.26} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_SUCCESS} opacity={0.2} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Büyükbaş vs küçükbaş hayvancılık (kavramsal, harita değil, değişmedi). */
export function BuyukbasVsKucukbasTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Büyükbaş ve küçükbaş hayvancılık farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Büyükbaş → bol OTLAK/yem (nemli-yeşil)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Karadeniz, Doğu Anadolu</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Küçükbaş → BOZKIR (kurak-otsu)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">İç Anadolu, Doğu Anadolu</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>bitki örtüsü türü ayrımı belirler</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel ürün-bölge testi. */
export function FinalTarimWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her ürünün iklim isteği, bölgesini haritada gösterir"
      kind="overview"
      legend={[
        { label: "çay/fındık", color: TEACH_SUCCESS },
        { label: "buğday", color: TEACH_PRIMARY },
        { label: "pamuk/zeytin/turunçgiller", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.28} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_PRIMARY} opacity={0.22} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}
