import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * COG-10 Türkiye'de Sanayi — Atlas Teaching System'e geçiş (25 konu
 * dönüşüm pipeline'ının 9. konusu). v1.2'nin elle çizilmiş Türkiye
 * anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Sanayi kolu-merkez eşleştirmesi nokta
 * bazlı gerçek şehir konumlarına bağlı — gerçek Türkiye rölyef haritası
 * (`turkiye-relief`) kullanıldı. Her merkez gerçek enlem-boylam
 * koordinatıdır (Karabük, Ereğli, İskenderun, İstanbul/Bursa/Kocaeli,
 * Kırıkkale, İzmir).
 *
 * Sanayi faktörleri, ham madde-pazar karşılaştırması, gelişim süreci,
 * Marmara keşfi ve kol-bölge karşılaştırması coğrafi konuma bağlı
 * olmadığı için yapısal SVG olarak kalır.
 */

const KARABUK = { lat: 41.2, lon: 32.63 };
const EREGLI = { lat: 41.28, lon: 31.42 };
const ISKENDERUN = { lat: 36.58, lon: 36.17 };
const ISTANBUL = { lat: 41.0, lon: 28.97 };
const BURSA = { lat: 40.18, lon: 29.06 };
const KOCAELI = { lat: 40.77, lon: 29.92 };
const KIRIKKALE = { lat: 39.85, lon: 33.52 };
const IZMIR = { lat: 38.42, lon: 27.14 };
const DENIZLI = { lat: 37.77, lon: 29.09 };
const GAZIANTEP = { lat: 37.06, lon: 37.38 };
const ADANA = { lat: 37.0, lon: 35.32 };

/** 0 — Sayfa geneli: başlıca sanayi kolları ve merkezleri tek bakışta. */
export function SanayiOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her sanayi kolu ham madde veya pazara yakın kurulur"
      kind="overview"
      legend={[
        { number: 1, label: "Marmara — tekstil/otomotiv (en gelişmiş)", color: TEACH_PRIMARY },
        { number: 2, label: "Karabük/Ereğli — demir-çelik", color: TEACH_WARNING },
        { number: 3, label: "Kırıkkale — petrokimya", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KARABUK} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...KIRIKKALE} number={3} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Sanayiyi etkileyen faktörler (kavramsal, harita değil, değişmedi). */
export function SanayiFaktorleriDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sanayiyi etkileyen faktörler">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Ham maddeye yakın → ağır sanayi, gıda
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kaynağa yakın kurulur (taşıma maliyeti düşer)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Pazara yakın → tüketim sanayisi
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">ayrıca enerji, sermaye, iş gücü, ulaşım, teşvik etkilidir</text>
    </svg>
  );
}

/** 2 — Discovery: Demir-çelik neden Karabük/Ereğli'de? */
export function DemirCelikDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İlk demir-çelik (1937), taş kömürüne yakın kuruldu"
      kind="overview"
      legend={[
        { number: 1, label: "Karabük — ilk demir-çelik (1937)", color: TEACH_WARNING },
        { number: 2, label: "Ereğli — taş kömürüne yakın", color: TEACH_WARNING },
        { number: 3, label: "İskenderun", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...KARABUK} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...EREGLI} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...ISKENDERUN} number={3} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Tekstil ve otomotiv merkezleri haritası. */
export function TekstilOtomotivMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Tekstil ve otomotiv: Marmara ağırlıklı, pazara yakın"
      kind="overview"
      legend={[
        { number: 1, label: "İstanbul, Bursa — tekstil+otomotiv", color: TEACH_PRIMARY },
        { number: 2, label: "Kocaeli — otomotiv", color: TEACH_SUCCESS },
        { number: 3, label: "Denizli, Gaziantep, Adana — tekstil", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...BURSA} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KOCAELI} number={2} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...DENIZLI} number={3} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...GAZIANTEP} number={3} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...ADANA} number={3} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Ham maddeye yakın vs pazara yakın sanayi (kavramsal, harita değil, değişmedi). */
export function HammaddeVsPazarTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Ham maddeye yakın ve pazara yakın sanayi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Ağır sanayi → HAM MADDEYE yakın kurulur
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">demir-çelik (Ereğli — taş kömürü), gıda (tarım)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Tüketim sanayisi → PAZARA yakın kurulur
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">ürünün hızlı ve ekonomik ulaşması için</text>
    </svg>
  );
}

/** 5 — Sanayinin gelişimi: devletçilik → özel sektör (yapısal sıra, harita değil, değişmedi). */
export function SanayiGelisimiDiagram() {
  return (
    <svg viewBox="0 0 300 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Sanayinin gelişim süreci">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="10" y="20" width="130" height="34" rx="4" style={{ fill: TEACH_WARNING, fillOpacity: 0.2 }} />
        <text x="75" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_WARNING }}>İlk yıllar (devletçilik)</text>
        <text x="75" y="47" textAnchor="middle" className="fill-current text-[8px]">1934 Plan, KİT&apos;ler, Karabük</text>
      </g>
      <text x="155" y="42" textAnchor="middle" className="fill-current text-sm">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="165" y="20" width="125" height="34" rx="4" style={{ fill: TEACH_PRIMARY, fillOpacity: 0.2 }} />
        <text x="227" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Sonraki dönem</text>
        <text x="227" y="47" textAnchor="middle" className="fill-current text-[8px]">özel sektör + teşvik → Marmara</text>
      </g>
      <text x="150" y="75" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>devlet öncülüğünden özel sektöre geçiş</text>
    </svg>
  );
}

/** 6 — Discovery: Marmara neden en gelişmiş sanayi bölgesi? (kavramsal, harita değil, değişmedi). */
export function MarmaraSanayiDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Marmara sanayi keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Marmara neden Türkiye&apos;nin sanayi kalbi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          sermaye + iş gücü + ulaşım + pazar bir arada
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Türkiye&apos;nin en gelişmiş sanayi bölgesi
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>tek bir avantaj değil, dört avantaj bir arada</text>
    </svg>
  );
}

/** 7 — Petrokimya ve gıda sanayisi haritası. */
export function PetrokimyaGidaMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Petrokimya noktasal, gıda sanayisi tüm bölgelere yayılmış"
      kind="overview"
      legend={[
        { number: 1, label: "Kocaeli (İzmit) — petrokimya", color: TEACH_DANGER },
        { number: 2, label: "İzmir — rafineri", color: TEACH_DANGER },
        { number: 3, label: "Kırıkkale — rafineri", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...KOCAELI} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...IZMIR} number={2} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...KIRIKKALE} number={3} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Sanayi kolu vs sanayi bölgesi (kavramsal, harita değil, değişmedi). */
export function SanayiKoluVsBolgeTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sanayi kolu ve sanayi bölgesi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Sanayi kolu → ürün türü
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">tekstil, demir-çelik, otomotiv, petrokimya</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Sanayi bölgesi → coğrafi alan
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Marmara, Ege, Akdeniz, İç Anadolu</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>bir bölgede birden çok kol bir arada bulunabilir</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel sanayi kolu-merkez testi. */
export function FinalSanayiWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Sanayi kolu-merkez eşleştirmesi haritada bir arada okunur"
      kind="overview"
      legend={[
        { number: 1, label: "Marmara: tekstil/otomotiv", color: TEACH_PRIMARY },
        { number: 2, label: "Karabük/Ereğli: demir-çelik", color: TEACH_WARNING },
        { number: 3, label: "Kırıkkale: petrokimya", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KARABUK} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...KIRIKKALE} number={3} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
