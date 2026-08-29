import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoRegionHighlight } from "./atlas";

/**
 * COG-12 Türkiye'nin Coğrafi Bölgeleri — Atlas Teaching System'e geçiş
 * (25 konu dönüşüm pipeline'ının 11. konusu). v1.2'nin elle çizilmiş
 * Türkiye anahatı tamamen terk edildi. Bu konu tüm coğrafya bilgisinin
 * bileşkesi olduğu için Atlas Kit'in en yoğun kullanıldığı derstir.
 *
 * Kaynak seçimi (pipeline adım 1): Yedi bölge doğrudan Türkiye
 * coğrafyasının kendisi — gerçek Türkiye rölyef haritası
 * (`turkiye-relief`) kullanıldı. Karadeniz/Marmara/Ege/Akdeniz/İç Anadolu
 * kutuları önceki konularla (COG-03/05/06/07/08/09/11) aynı gerçek
 * fiziki sınırları paylaşır. Doğu Anadolu ve Güneydoğu Anadolu kutuları
 * bu konuya özel olarak, iki bölgenin gerçek sınırının çakışmayacağı
 * şekilde (Doğu: kuzey enlem 38.0'dan başlar, Güneydoğu: 38.0'da biter)
 * hafifçe daraltıldı — önceki konularda tek başına gösterilen plato
 * kutusundan farklı olarak burada iki komşu bölgeyi net ayırmak gerekiyor.
 *
 * Ege vs Akdeniz kıyı tipi karşılaştırması ve en büyük/en küçük alan
 * karşılaştırması coğrafi konuma bağlı olmadığı için yapısal SVG olarak
 * kalır.
 */

const KARADENIZ_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 26.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];
const MARMARA_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.5, lon: 26.0 },
  { lat: 41.5, lon: 30.5 },
  { lat: 40.0, lon: 30.5 },
  { lat: 40.0, lon: 26.0 },
];
const EGE_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.0, lon: 26.0 },
  { lat: 40.0, lon: 28.5 },
  { lat: 36.5, lon: 28.5 },
  { lat: 36.5, lon: 26.0 },
];
const AKDENIZ_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 37.6, lon: 29.0 },
  { lat: 37.6, lon: 36.3 },
  { lat: 36.0, lon: 36.3 },
  { lat: 36.0, lon: 29.0 },
];
const IC_ANADOLU_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 31.0 },
  { lat: 40.5, lon: 36.0 },
  { lat: 37.5, lon: 36.0 },
  { lat: 37.5, lon: 31.0 },
];
const DOGU_ANADOLU_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 38.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 38.0, lon: 44.0 },
  { lat: 38.0, lon: 38.0 },
];
const GUNEYDOGU_ANADOLU_BOLGESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 38.0, lon: 37.0 },
  { lat: 38.0, lon: 42.5 },
  { lat: 36.3, lon: 42.5 },
  { lat: 36.3, lon: 37.0 },
];

/** 0 — Sayfa geneli: yedi bölge tek bakışta. */
export function BolgelerOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="1941 Coğrafya Kongresi — 7 bölge, her biri kendi özelliğiyle haritada okunur"
      kind="overview"
      legend={[
        { label: "Karadeniz", color: TEACH_PRIMARY },
        { label: "Marmara", color: TEACH_WARNING },
        { label: "Ege", color: TEACH_SUCCESS },
        { label: "Akdeniz", color: TEACH_DANGER },
        { label: "İç Anadolu", color: TEACH_PRIMARY },
        { label: "Doğu Anadolu", color: TEACH_WARNING },
        { label: "Güneydoğu Anadolu", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_BOLGESI} color={TEACH_PRIMARY} opacity={0.24} />
          <GeoRegionHighlight project={project} points={MARMARA_BOLGESI} color={TEACH_WARNING} opacity={0.22} />
          <GeoRegionHighlight project={project} points={EGE_BOLGESI} color={TEACH_SUCCESS} opacity={0.24} />
          <GeoRegionHighlight project={project} points={AKDENIZ_BOLGESI} color={TEACH_DANGER} opacity={0.2} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_BOLGESI} color={TEACH_PRIMARY} opacity={0.18} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_BOLGESI} color={TEACH_WARNING} opacity={0.2} />
          <GeoRegionHighlight project={project} points={GUNEYDOGU_ANADOLU_BOLGESI} color={TEACH_DANGER} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Bölge sistemi: aynı yedi bölge, 1941 vurgusuyla. */
export function BolgeSistemiMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Bölge sınırı il sınırıyla tam örtüşmez"
      kind="overview"
      legend={[
        { label: "Karadeniz", color: TEACH_PRIMARY },
        { label: "Marmara", color: TEACH_WARNING },
        { label: "Ege", color: TEACH_SUCCESS },
        { label: "Akdeniz", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_BOLGESI} color={TEACH_PRIMARY} opacity={0.22} />
          <GeoRegionHighlight project={project} points={MARMARA_BOLGESI} color={TEACH_WARNING} opacity={0.22} />
          <GeoRegionHighlight project={project} points={EGE_BOLGESI} color={TEACH_SUCCESS} opacity={0.24} />
          <GeoRegionHighlight project={project} points={AKDENIZ_BOLGESI} color={TEACH_DANGER} opacity={0.24} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Marmara ve Karadeniz nasıl ayrışır? */
export function MarmaraKaradenizMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İki komşu bölge, iki farklı kimlik"
      kind="overview"
      legend={[
        { label: "Karadeniz: her mevsim yağış, orman", color: TEACH_PRIMARY },
        { label: "Marmara: en gelişmiş sanayi, en yoğun nüfus", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_BOLGESI} color={TEACH_PRIMARY} opacity={0.28} />
          <GeoRegionHighlight project={project} points={MARMARA_BOLGESI} color={TEACH_WARNING} opacity={0.28} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Ege ve Akdeniz haritası. */
export function EgeAkdenizMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Ege ve Akdeniz: komşu ama farklı kıyı tipi"
      kind="overview"
      legend={[
        { label: "Ege: zeytin-incir-üzüm, girintili kıyı", color: TEACH_SUCCESS },
        { label: "Akdeniz: turunçgil-muz, Toroslar, Çukurova", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_BOLGESI} color={TEACH_SUCCESS} opacity={0.3} />
          <GeoRegionHighlight project={project} points={AKDENIZ_BOLGESI} color={TEACH_DANGER} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Ege vs Akdeniz (kavramsal, harita değil, değişmedi). */
export function EgeVsAkdenizTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Ege ve Akdeniz farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Ege → GİRİNTİLİ ÇIKINTILI kıyı, zeytin-incir-üzüm
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">dağlar kıyıya dik (enine kıyı)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Akdeniz → DÜZ kıyı, turunçgil-muz
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">dağlar (Toroslar) kıyıya paralel (boyuna kıyı)</text>
    </svg>
  );
}

/** 5 — İç Anadolu haritası. */
export function IcAnadoluMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Türkiye'nin en az yağış alan bölgesi"
      kind="overview"
      legend={[{ label: "İç Anadolu: karasal iklim, bozkır, buğday", color: TEACH_PRIMARY }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={IC_ANADOLU_BOLGESI} color={TEACH_PRIMARY} opacity={0.3} />}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Doğu Anadolu ile Güneydoğu Anadolu nasıl ayrışır? */
export function DoguVsGuneydoguDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İki komşu bölge, iki zıt üstünlük"
      kind="overview"
      legend={[
        { label: "Doğu Anadolu: en yüksek, en soğuk, en büyük alan", color: TEACH_WARNING },
        { label: "Güneydoğu: en küçük alan, en sıcak yaz, GAP", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_BOLGESI} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={GUNEYDOGU_ANADOLU_BOLGESI} color={TEACH_DANGER} opacity={0.32} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 7 — Bölgesel "en"ler haritası. */
export function BolgeselEnlerMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her üstünlük haritada belirli bir bölgeye sabittir"
      kind="overview"
      legend={[
        { label: "en çok yağış: Karadeniz", color: TEACH_PRIMARY },
        { label: "en yoğun nüfus/sanayi: Marmara", color: TEACH_WARNING },
        { label: "en az yağış: İç Anadolu", color: TEACH_SUCCESS },
        { label: "en yüksek + en büyük alan: Doğu Anadolu", color: TEACH_DANGER },
        { label: "en küçük alan + en sıcak yaz: Güneydoğu", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_BOLGESI} color={TEACH_PRIMARY} opacity={0.22} />
          <GeoRegionHighlight project={project} points={MARMARA_BOLGESI} color={TEACH_WARNING} opacity={0.2} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_BOLGESI} color={TEACH_SUCCESS} opacity={0.2} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_BOLGESI} color={TEACH_DANGER} opacity={0.2} />
          <GeoRegionHighlight project={project} points={GUNEYDOGU_ANADOLU_BOLGESI} color={TEACH_DANGER} opacity={0.3} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — En büyük alan vs en küçük alan (kavramsal, harita değil, değişmedi). */
export function EnBuyukVsEnKucukTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="En büyük ve en küçük alan farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          En BÜYÜK yüzölçümü → Doğu Anadolu
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">aynı zamanda en yüksek/engebeli bölge</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          En KÜÇÜK yüzölçümü → Güneydoğu Anadolu
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">aynı zamanda en sıcak yazlara sahip bölge</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): yedi bölge + bölgesel "en"ler testi. */
export function FinalBolgelerWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="7 bölge + bölgesel üstünlükler tüm coğrafya bilgisinin bileşkesidir"
      kind="overview"
      legend={[
        { label: "Karadeniz", color: TEACH_PRIMARY },
        { label: "Marmara", color: TEACH_WARNING },
        { label: "Ege", color: TEACH_SUCCESS },
        { label: "Akdeniz", color: TEACH_DANGER },
        { label: "İç Anadolu", color: TEACH_PRIMARY },
        { label: "Doğu Anadolu", color: TEACH_WARNING },
        { label: "Güneydoğu Anadolu", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_BOLGESI} color={TEACH_PRIMARY} opacity={0.24} />
          <GeoRegionHighlight project={project} points={MARMARA_BOLGESI} color={TEACH_WARNING} opacity={0.22} />
          <GeoRegionHighlight project={project} points={EGE_BOLGESI} color={TEACH_SUCCESS} opacity={0.24} />
          <GeoRegionHighlight project={project} points={AKDENIZ_BOLGESI} color={TEACH_DANGER} opacity={0.2} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_BOLGESI} color={TEACH_PRIMARY} opacity={0.18} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_BOLGESI} color={TEACH_WARNING} opacity={0.2} />
          <GeoRegionHighlight project={project} points={GUNEYDOGU_ANADOLU_BOLGESI} color={TEACH_DANGER} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}
