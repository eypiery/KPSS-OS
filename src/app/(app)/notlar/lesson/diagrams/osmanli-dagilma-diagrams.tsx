import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-07 Osmanlı Dağılma Dönemi (XIX. yy) için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Yeniçeri Ocağının kaldırılması (Vaka-i Hayriye, 1826). */
export function YeniceriAbolishedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yeniçeri Ocağının kaldırılması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Vaka-i Hayriye (1826)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">II. Mahmut — &quot;Hayırlı Olay&quot;</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Yeniçeri Ocağı kaldırıldı
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">yerine: Asakir-i Mansure-i Muhammediye</text>
    </svg>
  );
}

/** 2 — II. Mahmut'un diğer ıslahatları. */
export function IIMahmutReformsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Mahmut'un diğer ıslahatları">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">II. MAHMUT — DİĞER ISLAHATLAR</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Nazırlıklar</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Takvim-i Vekayi</text>
      </g>
      <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Divan yerine</text>
      <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">ilk resmî gazete</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="64" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ilk nüfus sayımı</text>
        <text x="195" y="64" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>müsadere kaldırıldı</text>
      </g>
      <line x1="20" y1="76" x2="240" y2="76" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="92" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>hepsi devleti MERKEZİLEŞTİRME amaçlı</text>
    </svg>
  );
}

/** 3 — II. Mahmut vs III. Selim: biri başardı, biri devrildi. */
export function IIMahmutVsIIISelimTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Mahmut ve III. Selim farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          III. Selim → Nizam-ı Cedit KURDU
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLDİ</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. Mahmut → Yeniçeriyi KALDIRDI
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1826 Vaka-i Hayriye ile BAŞARILI oldu</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de ıslahatçı ama sonuçları TERS</text>
    </svg>
  );
}

/** 4 — Tanzimat Fermanı (1839). */
export function TanzimatFermanDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Tanzimat Fermanı 1839">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Tanzimat Fermanı (1839)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Abdülmecit — Mustafa Reşit Paşa</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Padişah kendi yetkisini İLK KEZ sınırladı
        </text>
      </g>
      <text x="130" y="76" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">can-mal-namus güvenliği + kanun önünde eşitlik</text>
      <text x="130" y="92" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>TÜM tebaaya (genel) haklar</text>
      <text x="130" y="104" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">anayasal düzenin ilk adımı</text>
    </svg>
  );
}

/** 5 — Discovery: Islahat Fermanı neden farklı bir amaçla çıktı? */
export function IslahatFermanDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Islahat Fermanı 1856 keşfi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Bir savaş sonrası, dış baskı ne getirdi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Kırım Savaşı sonrası Avrupa baskısı
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Islahat Fermanı (1856)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">GAYRIMÜSLİMLERE yönelik tam eşitlik</text>
      <text x="130" y="106" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>memurluk, askerlik (bedelli), okul açma hakkı</text>
    </svg>
  );
}

/** 6 — Tanzimat vs Islahat Fermanı. */
export function TanzimatVsIslahatTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tanzimat ve Islahat Fermanı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Tanzimat (1839) → TÜM tebaa, İÇ ıslahat
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">padişah kendi isteğiyle yetkisini sınırladı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Islahat (1856) → GAYRIMÜSLİM, DIŞ baskı
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Kırım Savaşı/Avrupa etkisiyle çıktı</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>kapsam ve neden bakımından farklı iki ferman</text>
    </svg>
  );
}

/** 7 — I. Meşrutiyet (1876). */
export function IMesrutiyetDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Meşrutiyet 1876">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          I. Meşrutiyet (1876)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">II. Abdülhamit — Kanun-i Esasi (İLK anayasa)</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>Meclis-i Mebusan açıldı (ilk parlamento)</text>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="90" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          93 Harbi (1877-78) bahanesiyle meclis kapatıldı
        </text>
      </g>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">istibdat (baskı) dönemi başladı</text>
    </svg>
  );
}

/** 8 — II. Meşrutiyet (1908). */
export function IIMesrutiyetDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Meşrutiyet 1908">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. Meşrutiyet (1908)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İttihat ve Terakki baskısıyla anayasa yeniden</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>meclis tekrar açıldı</text>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="90" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          31 Mart Olayı (1909) → Abdülhamit tahttan indirildi
        </text>
      </g>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Hareket Ordusu bastırdı</text>
    </svg>
  );
}

/** 9 — I. Meşrutiyet vs II. Meşrutiyet. */
export function IMesrutiyetVsIIMesrutiyetTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Meşrutiyet ve II. Meşrutiyet farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          I. Meşrutiyet (1876) → anayasa İLK KEZ ilan
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">93 Harbi bahanesiyle KAPATILDI</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. Meşrutiyet (1908) → anayasa YENİDEN yürürlükte
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İttihat-Terakki baskısıyla, 32 yıl sonra</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ilk ilan ile yeniden yürürlük farklı olaylardır</text>
    </svg>
  );
}

/** 10 — Fikir akımları: dağılmayı önleme çabaları. */
export function IdeologiesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dağılmayı önleme fikir akımları">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">DAĞILMAYI ÖNLEME FİKİR AKIMLARI</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Osmanlıcılık</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>İslamcılık</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Türkçülük</text>
        <text x="195" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Batıcılık</text>
      </g>
      <text x="130" y="68" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">+ Adem-i Merkeziyetçilik</text>
      <line x1="20" y1="78" x2="240" y2="78" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Türkçülük ileride Millî Mücadele&apos;nin temeli olur</text>
    </svg>
  );
}

/** 11 — Kanun-i Esasi (1876) vs 1921 Teşkilat-ı Esasiye. */
export function KanuniEsasiVsCumhuriyetTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kanun-i Esasi ve Cumhuriyet anayasaları farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kanun-i Esasi (1876) → OSMANLI anayasası
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk Osmanlı anayasası, padişahlık sürüyor</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1921 Teşkilat-ı Esasiye → CUMHURİYET anayasası
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk Türk (Millî Mücadele dönemi) anayasası</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri Osmanlı, diğeri yeni bir devletin anayasası</text>
    </svg>
  );
}

/** 12 — Genel dağılma dönemi zaman çizelgesi. */
export function FinalDissolutionTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 125" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel dağılma dönemi zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Dağılma Dönemi</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1826</text>
        <text x="35" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Vaka-i Hayriye</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1839</text>
        <text x="95" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Tanzimat</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1856</text>
        <text x="155" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Islahat</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1876/1908</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Meşrutiyet</text>
      </g>
      <text x="130" y="117" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih farklı bir ferman/dönemi işaret eder</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Vaka-i Hayriye'den
 * II. Meşrutiyet'e NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function DagilmaMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 40, date: "1826", label: "Vaka-i Hayriye", up: true, color: TEACH_SUCCESS, cause: "merkezileşme" },
    { x: 150, date: "1839", label: "Tanzimat", up: false, color: TEACH_PRIMARY, cause: "Kırım Savaşı" },
    { x: 260, date: "1856", label: "Islahat", up: true, color: TEACH_WARNING, cause: "anayasa talebi" },
    { x: 380, date: "1876", label: "I. Meşrutiyet", up: false, color: TEACH_SUCCESS, cause: "93 Harbi bahanesi" },
    { x: 500, date: "1908-09", label: "II. Meşrutiyet", up: true, color: TEACH_DANGER },
  ];
  return (
    <svg viewBox="0 0 560 140" className="h-auto w-full text-foreground" aria-label="Osmanlı Dağılma Dönemi genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="545" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[8px] font-semibold tabular-nums" style={{ fill: n.color }}>
            {n.date}
          </text>
          <text x={n.x} y={n.up ? 56 : 117} textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">
            {n.label}
          </text>
          {i < nodes.length - 1 && (
            <>
              <text x={(n.x + nodes[i + 1].x) / 2} y="66" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">
                →
              </text>
              {n.cause && (
                <text
                  x={(n.x + nodes[i + 1].x) / 2}
                  y="78"
                  textAnchor="middle"
                  textLength={68}
                  lengthAdjust="spacingAndGlyphs"
                  className="text-[6px] font-medium italic"
                  style={{ fill: TEACH_DANGER }}
                >
                  → {n.cause}
                </text>
              )}
            </>
          )}
        </g>
      ))}
      <text x="280" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her ferman ve meşrutiyet dağılmayı durdurmaya çalışan farklı bir deneme
      </text>
    </svg>
  );
}
