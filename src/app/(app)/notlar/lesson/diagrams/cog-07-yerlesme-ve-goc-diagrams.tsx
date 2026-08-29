import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoFlowArrow, GeoRegionHighlight } from "./atlas";

/**
 * COG-07 Türkiye'de Yerleşme ve Göç — Atlas Teaching System'e geçiş
 * (25 konu dönüşüm pipeline'ının 6. konusu). v1.2'nin elle çizilmiş
 * Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Göç yönü ve yerleşme tipi doğrudan
 * Türkiye coğrafyasına bağlı — gerçek Türkiye rölyef haritası
 * (`turkiye-relief`) kullanıldı. İç Anadolu / Karadeniz kutuları
 * COG-03/05/06'daki aynı gerçek fiziki bölgeleri paylaşır. Göç okları
 * gerçek şehir/bölge koordinatları arasında çizilir (Doğu Anadolu ↔
 * İstanbul/Marmara); dış göç oku, gerçek yönü (Avrupa'ya doğru
 * kuzeybatı) haritanın gerçek sınırına kadar uzatır (yeni koordinat
 * uydurulmadan, COG-02/04'teki "sınıra interpolasyon" deseniyle aynı).
 *
 * Kır/kent türü, iç göç neden-sonuç, mevsimlik göç ve kentleşme
 * karşılaştırması coğrafi konuma bağlı olmadığı için yapısal SVG
 * olarak kalır.
 */

/** İç Anadolu Platosu — toplu yerleşme (su az). COG-03'teki plato kutusuyla aynı gerçek sınır. */
const IC_ANADOLU_PLATO: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 31.0 },
  { lat: 40.5, lon: 36.0 },
  { lat: 37.5, lon: 36.0 },
  { lat: 37.5, lon: 31.0 },
];

/** Karadeniz kıyı şeridi — dağınık yerleşme (su bol, engebeli). COG-04/05'teki kuşakla aynı gerçek sınır. */
const KARADENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 26.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];

/** Doğu Anadolu (göç veren) — gerçek yaklaşık merkez, Van/Ağrı civarı. */
const DOGU_KAYNAK = { lat: 39.5, lon: 43.0 };

/** İstanbul/Marmara (göç alan) — gerçek konum. */
const ISTANBUL_HEDEF = { lat: 41.0, lon: 28.97 };

/** Avrupa yönü — haritanın gerçek kuzeybatı sınırına interpolasyon (yeni koordinat uydurulmadı). */
const AVRUPA_SINIR = { lat: 42.3, lon: 25.6 };

/** 0 — Sayfa geneli: göç yönü + yerleşme tipleri tek bakışta. */
export function YerlesmeGocOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Göç kırdan kente, doğudan batıya akar; yerleşme suya göre şekillenir"
      kind="overview"
      legend={[
        { label: "Doğu → Batı/Marmara göçü", color: TEACH_DANGER },
        { label: "İç Anadolu — toplu yerleşme (su az)", color: TEACH_WARNING },
        { label: "Karadeniz — dağınık yerleşme (su bol)", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.3} />
          <GeoFlowArrow project={project} from={DOGU_KAYNAK} to={ISTANBUL_HEDEF} color={TEACH_DANGER} markerId="goc-overview-arrow" />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Kır vs Kent yerleşme türü (kavramsal, harita değil, değişmedi). */
export function KirKentTuruDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kır ve kent yerleşme türü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kır → tarım-hayvancılık, az nüfus
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">toplu (su az) veya dağınık (su bol-engebe)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kent → tarım dışı, çok nüfus
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">sanayi, ticaret, hizmet ekonomisi</text>
    </svg>
  );
}

/** 2 — Discovery: Toplu vs dağınık kır yerleşmesi (su faktörü). */
export function TopluDaginikMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Su faktörü yerleşme biçimini belirler"
      kind="overview"
      legend={[
        { label: "İç Anadolu: su az → TOPLU", color: TEACH_WARNING },
        { label: "Karadeniz: su bol-engebe → DAĞINIK", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.32} />
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.34} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — İç göç yönü haritası. */
export function IcGocYonMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İç göç: kırdan kente, doğudan batıya"
      kind="overview"
      legend={[{ label: "Doğu (az gelişmiş) → Batı (sanayi bölgeleri)", color: TEACH_DANGER }]}
    >
      {(project) => <GeoFlowArrow project={project} from={DOGU_KAYNAK} to={ISTANBUL_HEDEF} color={TEACH_DANGER} markerId="goc-yon-arrow" />}
    </AtlasCanvas>
  );
}

/** 4 — Toplu vs dağınık yerleşme (kavramsal, harita değil, değişmedi). */
export function TopluVsDaginikTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Toplu ve dağınık yerleşme farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Toplu yerleşme → SU AZ, düz arazi
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">İç Anadolu (kaynak etrafında toplanma)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Dağınık yerleşme → SU BOL, engebeli
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Karadeniz (her yerde su, tek noktaya gerek yok)</text>
    </svg>
  );
}

/** 5 — İç göç nedenleri ve sonuçları (ilişki diyagramı, kavramsal, değişmedi). */
export function IcGocNedenSonucDiagram() {
  return (
    <svg viewBox="0 0 300 150" className="h-auto w-full max-w-sm text-foreground" aria-label="İç göç nedenleri ve sonuçları">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">İÇ GÖÇ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="75" y="34" textAnchor="middle" className="text-[11px] font-semibold" style={{ fill: TEACH_DANGER }}>NEDENLER</text>
        <text x="75" y="50" textAnchor="middle" className="fill-current text-[9px]">iş, eğitim, sağlık</text>
        <text x="75" y="64" textAnchor="middle" className="fill-current text-[9px]">makineleşme (işgücü fazlası)</text>
        <text x="75" y="78" textAnchor="middle" className="fill-current text-[9px]">toprak yetersizliği</text>
      </g>
      <text x="150" y="60" textAnchor="middle" className="fill-current text-sm">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="225" y="34" textAnchor="middle" className="text-[11px] font-semibold" style={{ fill: TEACH_WARNING }}>SONUÇLAR</text>
        <text x="225" y="50" textAnchor="middle" className="fill-current text-[9px]">kentte: gecekondu, işsizlik</text>
        <text x="225" y="64" textAnchor="middle" className="fill-current text-[9px]">kırda: nüfus azalması</text>
        <text x="225" y="78" textAnchor="middle" className="fill-current text-[9px]">dağılışta dengesizlik</text>
      </g>
      <text x="150" y="105" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>en önemli itici neden ekonomiktir (iş olanağı)</text>
    </svg>
  );
}

/** 6 — Discovery: Mevsimlik göç neden farklıdır? (kavramsal, harita değil, değişmedi). */
export function MevsimlikGocDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Mevsimlik göç keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Tarım işçisi hasat bitince ne yapar?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          tarım/inşaat/turizm için GEÇİCİ gider
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          iş bitince geri DÖNER (dönüşlü)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>sürekli göçten farklı: kalıcı yer değiştirme yok</text>
    </svg>
  );
}

/** 7 — Dış göç: Türkiye'den Avrupa'ya işçi göçü + beyin göçü. */
export function DisGocMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Avrupa'ya işçi göçü (1960'lar)"
      kind="overview"
      legend={[{ label: "beyin göçü: nitelikli işgücü kaybı", color: TEACH_WARNING }]}
    >
      {(project) => <GeoFlowArrow project={project} from={ISTANBUL_HEDEF} to={AVRUPA_SINIR} color={TEACH_DANGER} markerId="dis-goc-arrow" />}
    </AtlasCanvas>
  );
}

/** 8 — Kentleşme vs çarpık kentleşme (kavramsal, harita değil, değişmedi). */
export function KentlesmeVsCarpikTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kentleşme ve çarpık kentleşme farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Sağlıklı kentleşme → SANAYİYLE birlikte
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">iş imkânı planlı büyümeyi destekler</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Çarpık kentleşme → SANAYİSİZ hızlı göç
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">gecekondulaşmaya yol açar</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): göç yönü + yerleşme tipi testi. */
export function FinalGocWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Göç yönü + yerleşme tipi haritada birlikte okunur"
      kind="overview"
      legend={[
        { label: "doğu → batı göçü", color: TEACH_DANGER },
        { label: "toplu (İç Anadolu)", color: TEACH_WARNING },
        { label: "dağınık (Karadeniz)", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.3} />
          <GeoFlowArrow project={project} from={DOGU_KAYNAK} to={ISTANBUL_HEDEF} color={TEACH_DANGER} markerId="goc-final-arrow" />
        </>
      )}
    </AtlasCanvas>
  );
}
