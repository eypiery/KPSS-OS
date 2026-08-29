import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-21 Dörtgenler ve Çokgenler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Çokgen iç açı toplamı: (n-2)·180°, üçgenlere bölme yöntemi. */
export function PolygonInteriorAngleSumDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Çokgen iç açı toplamı">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="18" textAnchor="middle" className="fill-current text-sm">Beşgen (n=5) → bir köşeden 3 üçgene bölünür</text>
      <g className={HOVER_HIGHLIGHT}>
        <polygon points="130,25 175,55 160,90 100,90 85,55" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="130" y1="25" x2="160" y2="90" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <line x1="130" y1="25" x2="100" y2="90" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
      </g>
      <text x="130" y="95" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>3 üçgen × 180° = (5−2)·180° = 540°</text>
    </svg>
  );
}

/** 2 — Dış açı toplamı: her zaman 360°, kenar sayısından bağımsız. */
export function ExteriorAngleSumDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Çokgen dış açı toplamı sabitliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Dış açılar toplamı = 360° (HER ZAMAN)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üçgende de, ongende de aynı: bir tam tur döner</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          İç açı toplamı (n−2)·180° DEĞİŞİR
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnız iç açı kenar sayısına bağlıdır, dış açı bağlı değildir</text>
    </svg>
  );
}

/** 3 — Düzgün çokgen: iç açı, dış açı, köşegen sayısı formülleri. */
export function RegularPolygonDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Düzgün çokgen formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>bir iç açı = (n−2)·180/n</text>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>bir dış açı = 360/n</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>köşegen sayısı = n(n−3)/2</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her köşeden kendisi ve komşuları hariç (n−3) köşegen çizilir</text>
    </svg>
  );
}

/** 4 — Paralelkenar ve dikdörtgen: özellikler ve alan. */
export function ParallelogramRectangleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Paralelkenar ve dikdörtgen özellikleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Paralelkenar: karşılıklı kenarlar paralel+eşit
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alan = taban × yükseklik</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Dikdörtgen: tüm açılar 90°, köşegenler EŞİT
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alan = uzun kenar × kısa kenar</text>
    </svg>
  );
}

/** 5 — Kare ve eşkenar dörtgen: özellikler ve alan. */
export function SquareRhombusDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kare ve eşkenar dörtgen özellikleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kare: kenarlar eşit + açılar 90°
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alan = kenar²; köşegen = kenar·√2</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Eşkenar dörtgen: kenarlar eşit, açılar 90° DEĞİL
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alan = köşegenlerin çarpımı / 2</text>
    </svg>
  );
}

/** 6 — Köşegen özellikleri: eşit (dikdörtgen/kare) vs dik (eşkenar dörtgen/kare/deltoid). */
export function DiagonalPropertiesTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Köşegen özellikleri karşılaştırması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Köşegenler EŞİT: dikdörtgen, kare
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">uzunlukları aynıdır, dik kesişmeleri gerekmez</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Köşegenler DİK: eşkenar dörtgen, kare, deltoid
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kare tek başına HEM eşit HEM dik köşegen taşır</text>
    </svg>
  );
}

/** 7 — Yamuk alanı: paralel kenarlar toplamı × yükseklik / 2. */
export function TrapezoidAreaDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Yamuk alan formülü">
      <g className={HOVER_HIGHLIGHT}>
        <polygon points="80,30 180,30 220,85 40,85" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="130" y="22" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>a (üst paralel kenar)</text>
        <text x="130" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>c (alt paralel kenar)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <line x1="110" y1="30" x2="110" y2="85" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <text x="118" y="60" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>h</text>
      </g>
      <text x="130" y="52" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>Alan = (a+c)·h/2</text>
      <text x="130" y="68" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">yan (paralel olmayan) kenarlar formüle GİRMEZ</text>
    </svg>
  );
}

/** 8 — Deltoid: iki çift ardışık kenar eşit, köşegenler dik. */
export function DeltoidDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Deltoid özellikleri">
      <g className={HOVER_HIGHLIGHT}>
        <polygon points="130,20 175,55 130,95 85,55" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="130" y1="20" x2="130" y2="95" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <line x1="85" y1="55" x2="175" y2="55" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
      </g>
      <text x="130" y="12" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki çift ARDIŞIK kenar eşit (üst ikisi, alt ikisi)</text>
      <text x="130" y="98" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>köşegenler dik → Alan=köşegen çarpımı/2</text>
    </svg>
  );
}

/** 9 — Dörtgen hiyerarşisi: kare ⊂ dikdörtgen ∩ eşkenar dörtgen ⊂ paralelkenar. */
export function QuadrilateralHierarchyDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Dörtgen hiyerarşisi">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="20" y="15" width="220" height="80" rx="8" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="130" y="28" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>Paralelkenar</text>
        <rect x="40" y="35" width="160" height="55" rx="6" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="130" y="47" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Dikdörtgen ∩ Eşkenar Dörtgen</text>
        <rect x="95" y="55" width="70" height="28" rx="4" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
        <text x="130" y="72" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Kare</text>
      </g>
      <text x="130" y="106" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">her kare dikdörtgendir ama her dikdörtgen kare değildir</text>
    </svg>
  );
}
