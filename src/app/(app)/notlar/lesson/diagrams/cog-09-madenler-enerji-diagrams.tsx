import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * COG-09 Türkiye'de Madenler ve Enerji Kaynakları — Atlas Teaching
 * System'e geçiş (25 konu dönüşüm pipeline'ının 8. konusu). v1.2'nin
 * elle çizilmiş Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Maden-yer eşleştirmesi tamamen nokta
 * bazlı gerçek şehir/ilçe konumlarına bağlı (Editorial Guidelines §6:
 * harita bağımlılığı "Evet") — gerçek Türkiye rölyef haritası
 * (`turkiye-relief`) kullanıldı. Her maden/santral konumu gerçek
 * enlem-boylam koordinatıdır (Balıkesir-Bigadiç, Elazığ, Sivas-Divriği,
 * Artvin-Murgul, Zonguldak, Denizli, Keban).
 *
 * Taş kömürü/linyit, enerji türleri, dışa bağımlılık keşfi ve termik/HES
 * karşılaştırması coğrafi konuma bağlı olmadığı için yapısal SVG olarak
 * kalır.
 */

const BALIKESIR_BOR = { lat: 39.38, lon: 28.13 };
const ESKISEHIR_BOR = { lat: 39.77, lon: 30.52 };
const KUTAHYA_BOR = { lat: 39.42, lon: 29.98 };
const ELAZIG_KROM = { lat: 38.68, lon: 39.22 };
const SIVAS_DIVRIGI_DEMIR = { lat: 39.37, lon: 38.12 };
const ARTVIN_MURGUL_BAKIR = { lat: 41.2, lon: 41.58 };
const ZONGULDAK_TASKOMURU = { lat: 41.45, lon: 31.79 };
const DENIZLI_JEOTERMAL = { lat: 37.77, lon: 29.09 };
const KEBAN_HES = { lat: 38.78, lon: 38.75 };

/** 0 — Sayfa geneli: başlıca madenler ve enerji kaynakları tek bakışta. */
export function MadenEnerjiOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Her maden haritada sabit bir yerle eşleşir — ezber değil konum"
      kind="overview"
      legend={[
        { number: 1, label: "Balıkesir/Kütahya — bor", color: TEACH_PRIMARY },
        { number: 2, label: "Elazığ — krom", color: TEACH_WARNING },
        { number: 3, label: "Sivas-Divriği — demir", color: TEACH_DANGER },
        { number: 4, label: "Zonguldak — taş kömürü", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...BALIKESIR_BOR} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...ELAZIG_KROM} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...SIVAS_DIVRIGI_DEMIR} number={3} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...ZONGULDAK_TASKOMURU} number={4} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Bor madeni haritası. */
export function BorMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Türkiye dünya bor rezervinde çok zengin"
      kind="overview"
      legend={[
        { number: 1, label: "Balıkesir (Bigadiç)", color: TEACH_PRIMARY },
        { number: 2, label: "Kütahya", color: TEACH_PRIMARY },
        { number: 3, label: "Eskişehir", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...BALIKESIR_BOR} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KUTAHYA_BOR} number={2} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...ESKISEHIR_BOR} number={3} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Krom nerede yoğunlaşır? */
export function KromDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Türkiye'nin en önemli krom alanı — ayrıca Eskişehir, Sivas"
      kind="overview"
      legend={[{ number: 1, label: "Elazığ (Guleman/Alacakaya)", color: TEACH_WARNING }]}
    >
      {(project) => <GeoNumberBadge project={project} {...ELAZIG_KROM} number={1} color={TEACH_WARNING} />}
    </AtlasCanvas>
  );
}

/** 3 — Demir, bakır, taş kömürü haritası. */
export function DemirBakirTasKomuruMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Üç maden, üç farklı bölge"
      kind="overview"
      legend={[
        { number: 1, label: "Sivas-Divriği — demir", color: TEACH_DANGER },
        { number: 2, label: "Artvin-Murgul — bakır", color: TEACH_SUCCESS },
        { number: 3, label: "Zonguldak — taş kömürü", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...SIVAS_DIVRIGI_DEMIR} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...ARTVIN_MURGUL_BAKIR} number={2} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...ZONGULDAK_TASKOMURU} number={3} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Taş kömürü vs linyit (kavramsal, harita değil, değişmedi). */
export function TasKomuruVsLinyitTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Taş kömürü ve linyit farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Taş kömürü → yalnızca ZONGULDAK
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">yüksek kalorili, demir-çelikte kullanılır</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Linyit → ÇOK SAYIDA alan
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">düşük kalorili, termik santrallerde kullanılır</text>
    </svg>
  );
}

/** 5 — Enerji kaynakları: fosil vs yenilenebilir (kavramsal, harita değil, değişmedi). */
export function EnerjiKaynaklariDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Enerji kaynakları türleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Fosil (yenilenemez) → kömür, petrol, doğal gaz
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">petrol-doğal gaz Türkiye&apos;de ithal edilir</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Yenilenebilir → HES, jeotermal, rüzgâr, güneş
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">jeotermal Ege, güneş Güneydoğu/İç Anadolu</text>
    </svg>
  );
}

/** 6 — Discovery: Türkiye neden yenilenebilire yönelir? (kavramsal, harita değil, değişmedi). */
export function DisaBagimliDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dışa bağımlılık keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Türkiye petrol ve doğal gazda neden dışarıya bağımlı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          yeterli petrol/doğal gaz rezervi yok
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          yenilenebilir kaynaklara yönelim önem kazanır
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>petrol açısından zengin demek yanlıştır</text>
    </svg>
  );
}

/** 7 — Santraller haritası. */
export function SantrallerMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Santral türü, enerji kaynağının bulunduğu yeri izler"
      kind="overview"
      legend={[
        { number: 1, label: "HES — Fırat (Keban)", color: TEACH_PRIMARY },
        { number: 2, label: "jeotermal — Denizli/Aydın", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...KEBAN_HES} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...DENIZLI_JEOTERMAL} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Termik santral vs HES (kavramsal, harita değil, değişmedi). */
export function TermikVsHesTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Termik santral ve HES farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Termik → LİNYİT/kömür havzasına yakın
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">linyit taşınması pahalı, yerinde yakılır</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          HES → AKARSU barajında
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Fırat üzerinde Atatürk, Keban</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): genel maden-enerji testi. */
export function FinalMadenEnerjiWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Maden ve enerji kaynağı konumu haritada birlikte okunur"
      kind="overview"
      legend={[
        { number: 1, label: "bor — Balıkesir", color: TEACH_PRIMARY },
        { number: 2, label: "krom — Elazığ", color: TEACH_WARNING },
        { number: 3, label: "taş kömürü — Zonguldak", color: TEACH_SUCCESS },
        { number: 4, label: "HES — Fırat (Keban)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...BALIKESIR_BOR} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...ELAZIG_KROM} number={2} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...ZONGULDAK_TASKOMURU} number={3} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...KEBAN_HES} number={4} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
