import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-11 Atatürk İnkılapları için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Siyasi inkılapların ilk iki adımı: Saltanat ve Cumhuriyet. */
export function FirstTwoStepsDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Saltanat kaldırılması ve Cumhuriyet ilanı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Saltanatın Kaldırılması (1 Kasım 1922)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">saltanat-halifelik ayrıldı, ulusal egemenlik güçlendi</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Cumhuriyetin İlanı (29 Ekim 1923)
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">M. Kemal ilk cumhurbaşkanı, İnönü ilk başbakan</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Ankara başkent oldu (13 Ekim 1923)</text>
    </svg>
  );
}

/** 2 — Halifeliğin kaldırılması ve aynı gün alınan kararlar. */
export function CaliphateAbolitionDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Halifeliğin kaldırılması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Halifeliğin Kaldırılması (3 Mart 1924)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">laikliğe geçişin en önemli adımı</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="56" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">AYNI GÜN alınan diğer kararlar:</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="74" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Tevhid-i Tedrisat Kanunu</text>
        <text x="195" y="74" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Şer&apos;iye Vekâleti kaldırıldı</text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>üç karar TEK bir günde alındı</text>
    </svg>
  );
}

/** 3 — Saltanat vs Halifelik: iki ayrı olay. */
export function SultanateVsCaliphateTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Saltanat ve Halifelik farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Saltanat → 1 Kasım 1922&apos;de kaldırıldı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">siyasi yönetim yetkisi (padişahlık)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Halifelik → 3 Mart 1924&apos;te kaldırıldı
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dinî liderlik (halifelik) — SONRA gitti</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>saltanat önce, halifelik sonra — iki ayrı yıl</text>
    </svg>
  );
}

/** 4 — Discovery: çok partili denemeler neden başarısız oldu? */
export function MultiPartyAttemptsDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 115" className="h-auto w-full max-w-sm text-foreground" aria-label="Çok partili hayat denemeleri keşfi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">İlk muhalefet partileri neden kapatıldı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Terakkiperver Cumhuriyet Fırkası (1924)
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk muhalefet → Şeyh Sait İsyanı sonrası KAPATILDI</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Serbest Cumhuriyet Fırkası (1930)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikinci deneme — bu da KISA SÜRDE kapandı</text>
      <text x="130" y="106" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>çok partili hayat henüz olgunlaşmamıştı</text>
    </svg>
  );
}

/** 5 — Türk Medeni Kanunu (1926). */
export function MedeniKanunDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Türk Medeni Kanunu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Türk Medeni Kanunu (1926)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İsviçre&apos;den uyarlandı</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>kadın-erkek eşitliği</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>tek eşlilik</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>resmî nikâh</text>
        <text x="195" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>miras/tanıklıkta eşitlik</text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>laik hukuk düzeninin temeli</text>
    </svg>
  );
}

/** 6 — Eğitim-kültür: Tevhid-i Tedrisat ve Harf İnkılabı. */
export function EducationCultureDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Tevhid-i Tedrisat ve Harf İnkılabı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Tevhid-i Tedrisat Kanunu (1924)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">öğretim birliği — tüm okullar Millî Eğitim&apos;e bağlandı</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Harf İnkılabı (1 Kasım 1928)
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Latin esaslı yeni Türk alfabesi</text>
      <text x="130" y="100" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Millet Mektepleri ile okuma-yazma seferberliği</text>
    </svg>
  );
}

/** 7 — Tevhid-i Tedrisat vs Harf İnkılabı. */
export function TevhidiTedrisatVsHarfTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tevhid-i Tedrisat ve Harf İnkılabı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Tevhid-i Tedrisat (1924) → ÖĞRETİM BİRLİĞİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">okulların TEK çatı altında toplanması</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Harf İnkılabı (1928) → YENİ ALFABE
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yazı sisteminin değişmesi</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>4 yıl arayla, ikisi de eğitim ama farklı konu</text>
    </svg>
  );
}

/** 8 — Türk Tarih Kurumu ve Türk Dil Kurumu. */
export function TTKandTDKDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Türk Tarih Kurumu ve Türk Dil Kurumu">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">KÜLTÜR KURUMLARI</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Türk Tarih Kurumu</text>
        <text x="65" y="46" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">1931</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Türk Dil Kurumu</text>
        <text x="195" y="46" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">1932</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Üniversite reformu (1933): Darülfünun → İstanbul Üniversitesi</text>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Tarih önce (1931), Dil sonra (1932)</text>
    </svg>
  );
}

/** 9 — TTK vs TDK sıra karışıklığı. */
export function TTKvsTDKTrapDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="TTK ve TDK sıra farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          1931 → Türk TARİH Kurumu
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">önce tarih araştırmaları kurumsallaştı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1932 → Türk DİL Kurumu
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bir yıl sonra dil araştırmaları kurumsallaştı</text>
    </svg>
  );
}

/** 10 — Toplumsal inkılaplar. */
export function SocialReformsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Toplumsal inkılaplar">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">TOPLUMSAL İNKILAPLAR</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Şapka Kanunu</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Tekke-Zaviye kapatıldı</text>
      </g>
      <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">25 Kasım 1925</text>
      <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">30 Kasım 1925</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          Soyadı Kanunu (1934)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Mustafa Kemal&apos;e &quot;Atatürk&quot; soyadı verildi</text>
    </svg>
  );
}

/** 11 — Discovery: kadın hakları aşamalı geldi. */
export function WomensRightsDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Kadın haklarının aşamalı gelişi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kadın hakları tek seferde mi kazanıldı?</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="30" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1926</text>
        <text x="30" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">hukuki eşitlik</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1930</text>
        <text x="90" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">belediye seçimi</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="150" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1933</text>
        <text x="150" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">muhtarlık</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1934</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">milletvekili</text>
      </g>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>hukuki eşitlikten siyasi hakka AŞAMA AŞAMA</text>
    </svg>
  );
}

/** 12 — Genel inkılaplar zaman çizelgesi. */
export function FinalReformsTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel inkılaplar zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Atatürk İnkılapları</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="30" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_WARNING }}>1922-24</text>
        <text x="30" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Siyasi</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1926</text>
        <text x="90" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Medeni Kanun</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="150" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1928</text>
        <text x="150" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Harf İnkılabı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_DANGER }}>1934</text>
        <text x="220" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Soyadı+seçim</text>
      </g>
      <text x="130" y="122" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her inkılap ayrı bir alana ve tarihe aittir</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Saltanattan Soyadı
 * Kanunu'na NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function InkilaplarMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 35, date: "1922", label: "Saltanat kalktı", up: true, color: TEACH_PRIMARY, cause: "Cumhuriyet yolu açıldı" },
    { x: 140, date: "1923-24", label: "Cumhuriyet/Halifelik", up: false, color: TEACH_PRIMARY, cause: "laik hukuk gerekti" },
    { x: 260, date: "1925-26", label: "Şapka/Medeni Kanun", up: true, color: TEACH_WARNING, cause: "okuryazarlık gerekti" },
    { x: 370, date: "1928", label: "Harf İnkılabı", up: false, color: TEACH_SUCCESS, cause: "kültür kurumları" },
    { x: 480, date: "1931-33", label: "TTK/TDK/Üniv.", up: true, color: TEACH_SUCCESS, cause: "kimlik + hak" },
    { x: 580, date: "1934", label: "Soyadı/Seçim Hakkı", up: false, color: TEACH_DANGER },
  ];
  return (
    <svg viewBox="0 0 630 140" className="h-auto w-full text-foreground" aria-label="Atatürk İnkılapları genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="615" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[8px] font-semibold tabular-nums" style={{ fill: n.color }}>
            {n.date}
          </text>
          <text x={n.x} y={n.up ? 56 : 117} textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">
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
                  textLength={66}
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
      <text x="310" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her inkılap belirli bir tarihe VE belirli bir alana aittir
      </text>
    </svg>
  );
}
