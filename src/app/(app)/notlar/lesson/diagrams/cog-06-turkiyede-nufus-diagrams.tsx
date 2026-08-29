import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoRegionHighlight } from "./atlas";

/**
 * COG-06 Türkiye'de Nüfus — Atlas Teaching System'e geçiş (25 konu
 * dönüşüm pipeline'ının 5. konusu). v1.2'nin elle çizilmiş Türkiye
 * anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Nüfus dağılışı doğrudan Türkiye
 * coğrafyasına bağlı — gerçek Türkiye rölyef haritası (`turkiye-relief`)
 * kullanıldı. Marmara kutusu COG-05'teki geçiş-iklimi kutusuyla, Doğu
 * Anadolu kutusu COG-03'teki platosu kutusuyla aynı gerçek sınırları
 * paylaşır (aynı fiziki bölge, farklı konu bağlamı).
 *
 * Piramit, sektörel dağılım, politika sırası ve doğal/beşerî karşılaştırması
 * coğrafi konuma bağlı olmadığı için yapısal SVG olarak kalır (konunun
 * doğasına uyulur, harita zorlanmaz).
 */

/** Marmara + kıyı ovaları — yoğun nüfus (beşerî: sanayi/ticaret). COG-05'teki Marmara geçiş kuşağıyla aynı gerçek sınır. */
const MARMARA_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.5, lon: 26.0 },
  { lat: 41.5, lon: 30.5 },
  { lat: 40.0, lon: 30.5 },
  { lat: 40.0, lon: 26.0 },
];

/** Doğu Anadolu Platosu — seyrek nüfus (doğal: yüksek/engebeli). COG-03'teki plato kutusuyla aynı gerçek sınır. */
const DOGU_ANADOLU_PLATO: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 38.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 37.5, lon: 44.0 },
  { lat: 37.5, lon: 38.0 },
];

/** Tuz Gölü çevresi — seyrek nüfus (doğal: kurak). Gerçek konum ~38.75°N, 33.4°E. */
const TUZ_GOLU_CEVRESI: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 39.1, lon: 32.9 },
  { lat: 39.1, lon: 34.0 },
  { lat: 38.4, lon: 34.0 },
  { lat: 38.4, lon: 32.9 },
];

/** 0 — Sayfa geneli: yoğun/seyrek bölgeler tek bakışta. */
export function NufusOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Doğal + beşerî etkenler nüfusun dağılışını belirler"
      kind="overview"
      legend={[
        { label: "Marmara — yoğun (sanayi/ticaret, beşerî)", color: TEACH_PRIMARY },
        { label: "Doğu Anadolu — seyrek (yüksek/engebeli, doğal)", color: TEACH_WARNING },
        { label: "Tuz Gölü çevresi — seyrek (kurak, doğal)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.3} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={TUZ_GOLU_CEVRESI} color={TEACH_DANGER} opacity={0.34} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Yoğun ve seyrek nüfuslu bölgeler haritası. */
export function YogunSeyrekMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Marmara + kıyı ovaları: yoğun — İç/Doğu yüksek kesim: seyrek"
      kind="overview"
      legend={[
        { label: "Yoğun", color: TEACH_PRIMARY },
        { label: "Seyrek", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.32} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.3} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Marmara neden en yoğun bölge? (kavramsal, harita değil, değişmedi). */
export function MarmaraDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Marmara nüfus yoğunluğu keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Marmara neden Türkiye&apos;nin en yoğun bölgesi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          sanayi + ticaret + ulaşım gelişmiş
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          iş imkânı → yoğun nüfus çeker
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>bu beşerî (ekonomik) bir nedendir, iklim değil</text>
    </svg>
  );
}

/** 3 — Seyrek nüfuslu bölgeler haritası. */
export function SeyrekBolgelerMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Seyrek nüfuslu bölgeler: yükseklik, engebe, kuraklık"
      kind="overview"
      legend={[
        { label: "Doğu Anadolu — yüksek/engebeli", color: TEACH_WARNING },
        { label: "Tuz Gölü çevresi — kurak", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={TUZ_GOLU_CEVRESI} color={TEACH_DANGER} opacity={0.34} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Doğal faktör vs beşerî faktör (kavramsal, harita değil, değişmedi). */
export function DogalVsBeseriTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğal ve beşerî faktör farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Doğal faktör → iklim, yer şekli, su, toprak
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">insan etkisi olmadan var olan koşullar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Beşerî faktör → sanayi, ticaret, ulaşım
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">insan faaliyetiyle oluşan koşullar</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Marmara&apos;nın yoğunluğu beşerî, Doğu&apos;nun seyrekliği doğaldır</text>
    </svg>
  );
}

/** 5 — Nüfus piramidi yorumu: geniş taban vs dar taban (kavramsal, harita değil, değişmedi). */
export function NufusPiramidiDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Nüfus piramidi yorumu">
      <g className={HOVER_HIGHLIGHT}>
        <polygon points="65,15 40,95 90,95" style={{ fill: TEACH_PRIMARY, fillOpacity: 0.35 }} stroke={TEACH_PRIMARY} strokeWidth="1" />
        <text x="65" y="106" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>geniş taban</text>
      </g>
      <text x="65" y="10" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">genç nüfus fazla</text>
      <g className={HOVER_HIGHLIGHT}>
        <polygon points="195,15 178,95 212,95" style={{ fill: TEACH_WARNING, fillOpacity: 0.35 }} stroke={TEACH_WARNING} strokeWidth="1" />
        <text x="195" y="106" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>daralan taban</text>
      </g>
      <text x="195" y="10" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">yaşlanma</text>
    </svg>
  );
}

/** 6 — Discovery: Sektörel dağılım gelişmişlikle nasıl değişir? (kavramsal, harita değil, değişmedi). */
export function SektorelDagilimDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sektörel dağılım keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Bir ülke geliştikçe çalışanların sektörü nasıl değişir?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          gelişmişlik artar
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          tarım payı azalır, hizmet payı artar
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>tarım payının yüksekliği az gelişmişlik göstergesidir</text>
    </svg>
  );
}

/** 7 — Nüfus politikaları dönemleri (yapısal sıra, harita değil, değişmedi). */
export function NufusPolitikalariDiagram() {
  return (
    <svg viewBox="0 0 300 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Nüfus politikaları dönemleri">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="10" y="20" width="80" height="34" rx="4" style={{ fill: TEACH_SUCCESS, fillOpacity: 0.2 }} />
        <text x="50" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_SUCCESS }}>İlk yıllar</text>
        <text x="50" y="47" textAnchor="middle" className="fill-current text-[8px]">ARTIRICI</text>
      </g>
      <text x="105" y="42" textAnchor="middle" className="fill-current text-sm">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="115" y="20" width="80" height="34" rx="4" style={{ fill: TEACH_WARNING, fillOpacity: 0.2 }} />
        <text x="155" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_WARNING }}>Ara dönem</text>
        <text x="155" y="47" textAnchor="middle" className="fill-current text-[8px]">DÜŞÜRÜCÜ</text>
      </g>
      <text x="210" y="42" textAnchor="middle" className="fill-current text-sm">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="220" y="20" width="75" height="34" rx="4" style={{ fill: TEACH_DANGER, fillOpacity: 0.2 }} />
        <text x="257" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_DANGER }}>Günümüz</text>
        <text x="257" y="47" textAnchor="middle" className="fill-current text-[8px]">yine ARTIRICI</text>
      </g>
      <text x="150" y="75" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>politika sabit değil, döneme göre değişir</text>
    </svg>
  );
}

/** 8 — Nüfus artış hızı vs doğal artış (kavramsal, harita değil, değişmedi). */
export function ArtisHiziVsDogalArtisTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Nüfus artış hızı ve doğal artış farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Doğal artış → doğum − ölüm
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">göçü içermez</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Nüfus artış hızı → doğal artış + göç
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">göçü de kapsar</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>göç eklenince iki değer birbirinden ayrışır</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel nüfus dağılışı testi. */
export function FinalNufusWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Doğal + beşerî etkenler haritada birlikte okunur"
      kind="overview"
      legend={[
        { label: "Marmara: yoğun (beşerî)", color: TEACH_PRIMARY },
        { label: "Doğu Anadolu: seyrek (doğal)", color: TEACH_WARNING },
        { label: "Tuz Gölü: seyrek (kurak)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.3} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={TUZ_GOLU_CEVRESI} color={TEACH_DANGER} opacity={0.34} />
        </>
      )}
    </AtlasCanvas>
  );
}
