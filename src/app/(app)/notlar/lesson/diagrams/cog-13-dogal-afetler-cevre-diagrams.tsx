import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, DAF_LINE, GeoRegionHighlight, KAF_LINE, type Projector } from "./atlas";

/**
 * COG-13 Türkiye'de Doğal Afetler ve Çevre Sorunları — Atlas Teaching
 * System'e geçiş (25 konu dönüşüm pipeline'ının 12. konusu, Coğrafya'nın
 * son konusu). v1.2'nin elle çizilmiş Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Afet-bölge eşleştirmesi doğrudan
 * Türkiye'nin kendi jeolojisi ve coğrafyasıyla ilgili — gerçek Türkiye
 * rölyef haritası (`turkiye-relief`) kullanıldı. Fay hatları (KAF/DAF) artık
 * `atlas/turkey-fault-lines.ts`'ten paylaşılan tek kaynak (COG-02'nin Golden
 * Reference revizyonunda çıkarıldı) — önceden bu dosyada yerel bir kopya
 * olarak ayrıca tanımlıydı, aynı değerlerle; şimdi COG-02 ile tek kaynaktan
 * besleniyor, veri veya görsel değişikliği yok. Karadeniz ve Doğu Anadolu
 * kutuları önceki konularla (COG-03/05/06/07/08/09/11/12) aynı gerçek fiziki
 * sınırları paylaşır.
 *
 * Heyelan keşfi, heyelan-çığ karşılaştırması, çevre sorunları listesi,
 * küresel ısınma zinciri ve doğal afet-çevre sorunu karşılaştırması
 * coğrafi konuma bağlı olmadığı için yapısal SVG olarak kalır.
 */

/** Karadeniz kıyı şeridi — heyelan (eğim+yağış+zemin). Önceki konularla aynı gerçek sınır. */
const KARADENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 26.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];

/** Doğu Anadolu Platosu — çığ (kar+dik yamaç). Önceki konularla aynı gerçek sınır. */
const DOGU_ANADOLU_PLATO: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 38.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 37.5, lon: 44.0 },
  { lat: 37.5, lon: 38.0 },
];

/** Gerçek koordinat dizisini haritada bir hat (fay) olarak çizer — COG-02'deki FaultLine ile aynı desen. */
function FaultLine({ project, points, color }: { project: Projector; points: ReadonlyArray<{ lat: number; lon: number }>; color: string }) {
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${project(p.lat, p.lon).x} ${project(p.lat, p.lon).y}`).join(" ");
  return <path d={d} fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />;
}

/** 0 — Sayfa geneli: deprem, heyelan, çığ tek bakışta. */
export function AfetlerCevreOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her afet türü kendi doğal koşuluyla haritada belirli bir bölgeye sabittir"
      kind="overview"
      legend={[
        { label: "deprem — fay hatları (KAF/DAF)", color: TEACH_DANGER },
        { label: "heyelan — Karadeniz", color: TEACH_PRIMARY },
        { label: "çığ — Doğu Anadolu", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.24} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.22} />
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Deprem: fay hatları haritası. */
export function DepremMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="En yıkıcı afet — Alp-Himalaya deprem kuşağı"
      kind="overview"
      legend={[
        { label: "KAF — Kuzey Anadolu Fayı", color: TEACH_DANGER },
        { label: "DAF — Doğu Anadolu Fayı", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Heyelan neden Karadeniz'de yoğunlaşır? (kavramsal, harita değil, değişmedi). */
export function HeyelanDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Heyelan keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Karadeniz&apos;de heyelan neden bu kadar sık?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[13px] font-semibold" style={{ fill: TEACH_PRIMARY }}>
          eğim + bol yağış + killi zemin
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">bir arada bulunur ↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          toprak kayması (heyelan)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>üç koşulun HEPSİ bir arada olmalı, tek koşul yetmez</text>
    </svg>
  );
}

/** 3 — Çığ haritası (sel/taşkın tek bir bölgeye sabit olmadığı için haritada gösterilmez, yalnız metinde kalır). */
export function CigSelMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Çığ dik yamaçta oluşur, kar örtüsü ister"
      kind="overview"
      legend={[{ label: "çığ — kar + dik yamaç (Doğu Anadolu)", color: TEACH_WARNING }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.3} />}
    </AtlasCanvas>
  );
}

/** 4 — Heyelan vs çığ (kavramsal, harita değil, değişmedi). */
export function HeyelanVsCigTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Heyelan ve çığ farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Heyelan → eğim+YAĞIŞ+zemin (Karadeniz)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">toprak/kaya kütlesi kayar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Çığ → KAR+dik yamaç (Doğu Anadolu)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kar kütlesi kayar</text>
    </svg>
  );
}

/** 5 — Çevre sorunları türleri (kavramsal, harita değil, değişmedi). */
export function CevreSorunlariDiagram() {
  const rows: Array<{ name: string; cause: string }> = [
    { name: "Hava kirliliği", cause: "fosil yakıt, sanayi, trafik" },
    { name: "Su kirliliği", cause: "sanayi/evsel atık, tarım ilacı" },
    { name: "Toprak kirliliği", cause: "yanlış tarım, aşırı gübre" },
    { name: "Küresel ısınma", cause: "sera gazları" },
    { name: "Ormansızlaşma", cause: "yangın, kaçak kesim" },
  ];
  return (
    <svg viewBox="0 0 300 165" className="h-auto w-full max-w-sm text-foreground" aria-label="Çevre sorunları türleri">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">ÇEVRE SORUNLARI (insan etkili)</text>
      {rows.map((row, i) => (
        <g key={row.name} className={HOVER_HIGHLIGHT}>
          <rect x="10" y={24 + i * 27} width="280" height="22" rx="3" style={{ fill: TEACH_WARNING, fillOpacity: 0.12 }} />
          <text x="20" y={38 + i * 27} className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>{row.name}</text>
          <text x="200" y={38 + i * 27} textAnchor="middle" className="fill-current text-[9px]">{row.cause}</text>
        </g>
      ))}
    </svg>
  );
}

/** 6 — Discovery: Küresel ısınma nasıl bir zincir etkisi yaratır? (kavramsal, harita değil, değişmedi). */
export function KureselIsinmaDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Küresel ısınma zinciri keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Sera gazları atmosfere birikince ne olur?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          sera gazları birikir → küresel ısınma
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          kuraklık + düzensiz yağış
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>bu, doğal afetleri de dolaylı olarak artırabilir</text>
    </svg>
  );
}

/** 7 — Afet-bölge eşleştirme haritası. */
export function AfetBolgeEslesmeMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Afet yönetiminden AFAD sorumludur"
      kind="overview"
      legend={[
        { label: "deprem — fay hatları", color: TEACH_DANGER },
        { label: "heyelan — Karadeniz", color: TEACH_PRIMARY },
        { label: "çığ — Doğu Anadolu", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.28} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.26} />
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Doğal afet vs çevre sorunu (kavramsal, harita değil, değişmedi). */
export function DogalAfetVsCevreSorunuTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğal afet ve çevre sorunu farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Doğal afet → doğa kaynaklı (deprem, çığ)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">insan etkisi olmadan da oluşabilir</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Çevre sorunu → insan kaynaklı (kirlilik, ısınma)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">insan faaliyetiyle ortaya çıkar/artar</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel afet-çevre testi. */
export function FinalAfetlerCevreWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Afet-bölge eşleştirmesi + doğal/çevre ayrımı bir arada okunur"
      kind="overview"
      legend={[
        { label: "deprem", color: TEACH_DANGER },
        { label: "heyelan", color: TEACH_PRIMARY },
        { label: "çığ", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_PRIMARY} opacity={0.24} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.22} />
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
