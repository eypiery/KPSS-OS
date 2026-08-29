import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoRegionHighlight } from "./atlas";

/**
 * COG-05 Türkiye'de İklim ve Bitki Örtüsü — Atlas Teaching System'e geçiş
 * (25 konu dönüşüm pipeline'ının 4. konusu). v1.2'nin elle çizilmiş
 * Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Konu tamamen Türkiye'nin kendi iklim
 * bölgeleriyle ilgili — en uygun gerçek harita, önceki pilotlarda
 * doğrulanmış Türkiye RÖLYEF haritası (`BASE_MAPS["turkiye-relief"]`),
 * çünkü rölyef (dağ uzanışı, yükselti) iklim-bitki örtüsü ilişkisinin
 * doğrudan nedeni. İklim bölgesi sınırları GERÇEK coğrafi yaklaşık
 * dikdörtgenlerdir (Karadeniz kıyı şeridi COG-04'teki havza kutusuyla
 * aynı gerçek sınırları paylaşır — dağların kıyıya paralel uzanışı
 * nedeniyle iki konu da aynı fiziki şeridi işaret eder).
 *
 * Maki/bozkır karşılaştırması ve iklim faktörleri kavramsal SVG olarak kalır.
 */

/** Karadeniz iklim kuşağı — COG-04'teki havza kutusuyla aynı gerçek kıyı şeridi (dağlar kıyıya paralel, nem içeri giremez). */
const KARADENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 26.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 26.0 },
];

/** Ege kıyısı — Akdeniz iklim kuşağının batı kanadı. */
const EGE_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.0, lon: 26.0 },
  { lat: 40.0, lon: 28.5 },
  { lat: 36.5, lon: 28.5 },
  { lat: 36.5, lon: 26.0 },
];

/** Akdeniz kıyısı — Akdeniz iklim kuşağının güney kanadı. */
const AKDENIZ_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 37.6, lon: 29.0 },
  { lat: 37.6, lon: 36.3 },
  { lat: 36.0, lon: 36.3 },
  { lat: 36.0, lon: 29.0 },
];

/** İç Anadolu + Doğu Anadolu — karasal iklim kuşağı. */
const KARASAL_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 40.5, lon: 32.0 },
  { lat: 40.5, lon: 44.0 },
  { lat: 37.0, lon: 44.0 },
  { lat: 37.0, lon: 32.0 },
];

/** Marmara (Güney Marmara/Akdeniz etkisi hariç) — geçiş iklimi. */
const MARMARA_ZONE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.5, lon: 26.0 },
  { lat: 41.5, lon: 30.5 },
  { lat: 40.0, lon: 30.5 },
  { lat: 40.0, lon: 26.0 },
];

/** 0 — Sayfa geneli: dört iklim kuşağı tek bakışta. */
export function ClimateOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Dört iklim kuşağı: kıyı şeridi + iç kesim"
      kind="overview"
      legend={[
        { label: "Karadeniz — her mevsim yağışlı → orman", color: TEACH_SUCCESS },
        { label: "Akdeniz/Ege — yaz kurak → maki", color: TEACH_WARNING },
        { label: "Karasal — yaz-kış farkı fazla → bozkır", color: TEACH_DANGER },
        { label: "Marmara — geçiş iklimi", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.3} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={KARASAL_ZONE} color={TEACH_DANGER} opacity={0.24} />
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Nem/yağış gradyanı: kıyıdan iç kesime azalma + yükselti etkisi. */
export function MoistureGradientMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Kıyıdan iç kesime nem azalır, yükseldikçe sıcaklık düşer"
      kind="overview"
      legend={[
        { label: "NEMLİ — kıyı (denize yakın)", color: TEACH_SUCCESS },
        { label: "KURAK — iç kesim (denizden uzak)", color: TEACH_DANGER },
      ]}
    >
      {(project) => <GeoRegionHighlight project={project} points={KARASAL_ZONE} color={TEACH_DANGER} opacity={0.28} />}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Karadeniz kıyısı hangi bitki örtüsünü besler? */
export function KaradenizClimateMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her mevsim yağışlı → ORMAN"
      kind="overview"
      legend={[{ label: "Karadeniz iklimi — yazlar serin, kışlar (kıyıda) ılık", color: TEACH_SUCCESS }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.34} />}
    </AtlasCanvas>
  );
}

/** 3 — Discovery: Akdeniz/Ege kıyısı hangi bitki örtüsünü besler? */
export function AkdenizClimateMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Yaz kurak-sıcak, kış ılık-yağışlı → MAKİ (+ kızılçam)"
      kind="overview"
      legend={[{ label: "Akdeniz, Ege, Güney Marmara kıyıları", color: TEACH_WARNING }]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.34} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.34} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Maki vs Bozkır: iklim-bitki örtüsü karışıklığı (kavramsal, harita değil, değişmedi). */
export function MakiVsBozkirTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Maki ve bozkır farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Maki → Akdeniz ikliminin çalısı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kuraklığa dayanıklı, kışı ılık-yağışlı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Bozkır → Karasal iklimin otu
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kışı soğuk-karlı, yazı kurak iç kesim</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>biri çalı (kıyı), diğeri ot (iç kesim)</text>
    </svg>
  );
}

/** 5 — Karasal iklim: iç kesimlerin bozkırı. */
export function KarasalClimateMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Yaz kurak-sıcak, kış soğuk-karlı → BOZKIR (step)"
      kind="overview"
      legend={[{ label: "İç Anadolu + Doğu Anadolu", color: TEACH_DANGER }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={KARASAL_ZONE} color={TEACH_DANGER} opacity={0.3} />}
    </AtlasCanvas>
  );
}

/** 6 — Marmara: geçiş iklimi. */
export function MarmaraTransitionMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Marmara — Karadeniz + Akdeniz + karasal arası geçiş"
      kind="overview"
      legend={[{ label: "Marmara bölgesi", color: TEACH_PRIMARY }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.3} />}
    </AtlasCanvas>
  );
}

/** 7 — Karadeniz vs Akdeniz: yağış rejimi karışıklığı (kavramsal, harita değil, değişmedi). */
export function KaradenizVsAkdenizRainfallTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Karadeniz ve Akdeniz yağış rejimi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Karadeniz → HER MEVSİM yağışlı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">yaz da dahil, kurak mevsim yok</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Akdeniz → YAZI kurak
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">yağış kışa toplanır</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ayırt eden şey: yazın yağışlı mı, kurak mı</text>
    </svg>
  );
}

/** 8 — Türkiye iklimini etkileyen faktörler (kavramsal, harita değil, değişmedi). */
export function ClimateFactorsDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Türkiye iklimini etkileyen faktörler">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">İKLİMİ ETKİLEYEN FAKTÖRLER</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>orta kuşak</text>
        <text x="65" y="46" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">dört mevsim</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>üç tarafı deniz</text>
        <text x="195" y="46" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">özel konum</text>
      </g>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>yükselti (↑ doğuya)</text>
        <text x="65" y="88" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">sıcaklık azalır</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>dağlar kıyıya paralel</text>
        <text x="195" y="88" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">nem içeri giremez</text>
      </g>
      <text x="130" y="104" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>bu yüzden iç kesimler karasal, kıyılar ılıman</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): dört iklim kuşağı + bitki örtüsü testi. */
export function FinalClimateMapWorkedDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İklim kuşağı → bitki örtüsü eşleştirmesi haritada test edilir"
      kind="overview"
      legend={[
        { label: "orman — her mevsim yağışlı", color: TEACH_SUCCESS },
        { label: "bozkır — yaz kurak, kış karlı", color: TEACH_DANGER },
        { label: "maki — yaz kurak, kış yağışlı", color: TEACH_WARNING },
        { label: "geçiş", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_ZONE} color={TEACH_SUCCESS} opacity={0.3} />
          <GeoRegionHighlight project={project} points={EGE_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={AKDENIZ_ZONE} color={TEACH_WARNING} opacity={0.3} />
          <GeoRegionHighlight project={project} points={KARASAL_ZONE} color={TEACH_DANGER} opacity={0.24} />
          <GeoRegionHighlight project={project} points={MARMARA_ZONE} color={TEACH_PRIMARY} opacity={0.26} />
        </>
      )}
    </AtlasCanvas>
  );
}
