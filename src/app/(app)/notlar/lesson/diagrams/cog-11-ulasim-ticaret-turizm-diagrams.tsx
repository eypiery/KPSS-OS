import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge, GeoRegionHighlight } from "./atlas";

/**
 * COG-11 Türkiye'de Ulaşım, Ticaret ve Turizm — Atlas Teaching System'e
 * geçiş (25 konu dönüşüm pipeline'ının 10. konusu). v1.2'nin elle
 * çizilmiş Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Turizm değeri-yer eşleştirmesi nokta
 * ve bölge bazlı gerçek konumlara bağlı — gerçek Türkiye rölyef haritası
 * (`turkiye-relief`) kullanıldı. Ege/Akdeniz kıyı kuşağı önceki konularla
 * (COG-05/08) aynı gerçek sınırı paylaşır; Kapadokya, Efes, Pamukkale,
 * İstanbul, Uludağ, Palandöken, Erciyes gerçek nokta koordinatlarıdır.
 *
 * Ulaşım türleri, engebe keşfi, kara/deniz yolu karşılaştırması, dış
 * ticaret açığı keşfi, ihracat/ithalat ve doğal/kültürel turizm
 * karşılaştırması coğrafi konuma bağlı olmadığı için yapısal SVG olarak
 * kalır.
 */

/** Ege+Akdeniz kıyı kuşağı — deniz turizmi. COG-05/08'deki bölgelerle aynı gerçek sınır. */
const EGE_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.0, lon: 26.0 },
  { lat: 40.0, lon: 28.5 },
  { lat: 36.5, lon: 28.5 },
  { lat: 36.5, lon: 26.0 },
];
const AKDENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 37.6, lon: 29.0 },
  { lat: 37.6, lon: 36.3 },
  { lat: 36.0, lon: 36.3 },
  { lat: 36.0, lon: 29.0 },
];

const KAPADOKYA = { lat: 38.65, lon: 34.83 };
const UYLUDAG = { lat: 40.08, lon: 29.22 };
const PALANDOKEN = { lat: 39.87, lon: 41.28 };
const ERCIYES = { lat: 38.52, lon: 35.45 };
const EFES = { lat: 37.94, lon: 27.34 };
const PAMUKKALE = { lat: 37.92, lon: 29.12 };
const ISTANBUL = { lat: 41.0, lon: 28.97 };

/** 0 — Sayfa geneli: turizm değerleri tek bakışta. */
export function UlasimTicaretTurizmOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her turizm türü kendi coğrafi koşuluyla haritada okunur"
      kind="overview"
      legend={[
        { label: "deniz turizmi — Akdeniz/Ege kıyısı", color: TEACH_PRIMARY },
        { number: 1, label: "Kapadokya — kültür turizmi", color: TEACH_WARNING },
        { number: 2, label: "Palandöken — kış turizmi", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoNumberBadge project={project} {...KAPADOKYA} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...PALANDOKEN} number={2} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Ulaşım türleri (kavramsal, harita değil, değişmedi). */
export function UlasimTurleriDiagram() {
  const rows: Array<{ name: string; feature: string }> = [
    { name: "Kara yolu", feature: "en yaygın, esnek" },
    { name: "Demir yolu", feature: "ağır yük, ucuz ama esnek değil" },
    { name: "Deniz yolu", feature: "en ucuz, dış ticarette önemli" },
    { name: "Hava yolu", feature: "en hızlı, en pahalı" },
  ];
  return (
    <svg viewBox="0 0 300 140" className="h-auto w-full max-w-sm text-foreground" aria-label="Ulaşım türleri">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">ULAŞIM TÜRLERİ</text>
      {rows.map((row, i) => (
        <g key={row.name} className={HOVER_HIGHLIGHT}>
          <rect x="10" y={24 + i * 27} width="280" height="22" rx="3" style={{ fill: TEACH_PRIMARY, fillOpacity: 0.12 }} />
          <text x="20" y={38 + i * 27} className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>{row.name}</text>
          <text x="180" y={38 + i * 27} textAnchor="middle" className="fill-current text-[9px]">{row.feature}</text>
        </g>
      ))}
    </svg>
  );
}

/** 2 — Discovery: Engebe ulaşımı nasıl etkiler? (kavramsal, harita değil, değişmedi). */
export function EngebeDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Engebenin ulaşıma etkisi keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Dağlık bir arazide yol yapmak neden pahalı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          engebeli arazi → tünel, viyadük gerekir
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          kara/demir yolu maliyeti artar
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Türkiye&apos;nin genç-dağlık yapısı bu maliyeti artırır</text>
    </svg>
  );
}

/** 3 — Deniz ve kış turizmi haritası. */
export function DenizKisTurizmiMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Deniz turizmi kıyıda (yaz), kış turizmi yüksek dağda"
      kind="overview"
      legend={[
        { label: "Akdeniz/Ege kıyısı — deniz turizmi (yaz)", color: TEACH_PRIMARY },
        { number: 1, label: "Uludağ", color: TEACH_DANGER },
        { number: 2, label: "Palandöken/Erciyes — kış turizmi", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_PRIMARY} opacity={0.3} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.3} />
          <GeoNumberBadge project={project} {...UYLUDAG} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...PALANDOKEN} number={2} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...ERCIYES} number={2} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Kara yolu vs deniz yolu (kavramsal, harita değil, değişmedi). */
export function KaraVsDenizYoluTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kara yolu ve deniz yolu farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kara yolu → en YAYGIN, ESNEK
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">her noktaya ulaşabilir, hızlı planlanır</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Deniz yolu → en UCUZ, dış ticarette önemli
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">liman/kıyı gerektirir, esnek değildir</text>
    </svg>
  );
}

/** 5 — Kültür turizmi haritası. */
export function KulturTurizmiMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Kültür turizmi: antik kentler + tarihî doku"
      kind="overview"
      legend={[
        { number: 1, label: "Kapadokya", color: TEACH_WARNING },
        { number: 2, label: "Efes, Pamukkale", color: TEACH_WARNING },
        { number: 3, label: "İstanbul", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...KAPADOKYA} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...EFES} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...PAMUKKALE} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...ISTANBUL} number={3} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Dış ticaret açığı neden oluşur? (kavramsal, harita değil, değişmedi). */
export function DisTicaretAcigiDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dış ticaret açığı keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Türkiye enerjide dışa bağımlıysa, ticarette ne olur?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          petrol+doğal gaz ithalatı yüksek
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          ithalat &gt; ihracat → dış ticaret açığı
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>enerji ithalatı açığın en etkili kalemidir</text>
    </svg>
  );
}

/** 7 — İhracat vs ithalat kalemleri (kavramsal, harita değil, değişmedi). */
export function IhracatVsIthalatDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İhracat ve ithalat kalemleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          İhracat (satış) → tekstil, otomotiv, tarım
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">gıda, beyaz eşya de öne çıkar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          İthalat (alış) → petrol, doğal gaz, teknoloji
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">ham madde, makine de öne çıkar</text>
    </svg>
  );
}

/** 8 — Doğal turizm değeri vs kültürel turizm değeri (kavramsal, harita değil, değişmedi). */
export function DogalVsKulturelTurizmTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğal ve kültürel turizm değeri farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Doğal değer → deniz-güneş-kum, termal
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Akdeniz-Ege kıyısı, kaplıcalar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Kültürel değer → antik kent, tarihî doku
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Kapadokya, Efes, Pamukkale, İstanbul</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel turizm değeri-yer testi. */
export function FinalTurizmWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Turizm değeri-yer eşleştirmesi haritada bir arada okunur"
      kind="overview"
      legend={[
        { label: "deniz turizmi", color: TEACH_PRIMARY },
        { number: 1, label: "Kapadokya — kültür", color: TEACH_WARNING },
        { number: 2, label: "Palandöken — kış", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoNumberBadge project={project} {...KAPADOKYA} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...PALANDOKEN} number={2} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
