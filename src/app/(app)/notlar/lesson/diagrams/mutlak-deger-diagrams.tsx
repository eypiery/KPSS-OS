import { HOVER_HIGHLIGHT, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-07 Mutlak Değer için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — |x| tanımı: sayının 0'a olan uzaklığı (yön önemsiz). */
export function AbsoluteValueDefinitionDiagram() {
  return (
    <svg viewBox="0 0 280 90" className="h-auto w-full max-w-md text-foreground" aria-label="Mutlak değer tanımı">
      <line x1="20" y1="40" x2="260" y2="40" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="140" cy="40" r="4" fill="currentColor" />
      <text x="140" y="58" textAnchor="middle" className="fill-current text-xs">0</text>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="60" cy="40" r="5" fill={TEACH_PRIMARY} />
        <path d="M 60 25 L 140 25" stroke={TEACH_PRIMARY} strokeWidth="1.5" strokeDasharray="3 2" />
        <text x="100" y="18" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>uzaklık = 4</text>
        <text x="60" y="58" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>−4</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="220" cy="40" r="5" fill={TEACH_WARNING} />
        <path d="M 140 25 L 220 25" stroke={TEACH_WARNING} strokeWidth="1.5" strokeDasharray="3 2" />
        <text x="180" y="18" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>uzaklık = 4</text>
        <text x="220" y="58" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>4</text>
      </g>
      <text x="140" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">|−4| = |4| = 4 (yön önemsiz, uzaklık aynı)</text>
    </svg>
  );
}

/** 2 — Üçgen eşitsizliği: |x+y| ≤ |x|+|y| (eşitlik değil). */
export function TriangleInequalityDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üçgen eşitsizliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          |x+y| ≤ |x| + |y|
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-xs text-muted-foreground">Örn: x=3, y=−5</text>
      <text x="130" y="70" textAnchor="middle" className="fill-current text-xs">|3+(−5)|=2 ama |3|+|−5|=8 → 2≤8 (eşit DEĞİL)</text>
      <text x="130" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
        Toplamaya DAĞILMAZ — yalnızca ≤ garantidir
      </text>
    </svg>
  );
}

/** 3 — √(x²) = |x|: x negatifken kök işlemi negatif çıkışı önler. */
export function SqrtSquareDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök-kare ilişkisi">
      <text x="60" y="25" textAnchor="middle" className="fill-current text-sm">x = −3</text>
      <text x="130" y="25" textAnchor="middle" className="fill-current text-lg">→</text>
      <text x="200" y="25" textAnchor="middle" className="fill-current text-sm">x² = 9</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          √9 = 3 = |−3|
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-xs text-muted-foreground">√(x²) = |x|, x&apos;in kendisi DEĞİL (x negatifken)</text>
    </svg>
  );
}

/** 4 — |x|=a denkleminin iki dalı: x=a veya x=−a. */
export function EquationSolutionDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Mutlak değerli denklem çözümü">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">|x| = 5</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="70" cy="55" r="5" fill={TEACH_PRIMARY} />
        <text x="70" y="75" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>x=−5</text>
        <circle cx="190" cy="55" r="5" fill={TEACH_WARNING} />
        <text x="190" y="75" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>x=5</text>
      </g>
      <circle cx="130" cy="55" r="3" fill="currentColor" />
    </svg>
  );
}

/** 5 — |x−a|=b geometrik yorumu: a'dan b uzaklıktaki iki nokta. */
export function DistanceDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Uzaklık yorumu">
      <line x1="20" y1="45" x2="240" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="130" cy="45" r="4" fill="currentColor" />
      <text x="130" y="62" textAnchor="middle" className="fill-current text-xs">a=2</text>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="60" cy="45" r="5" fill={TEACH_PRIMARY} />
        <text x="60" y="28" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>x=a−b=−5</text>
        <circle cx="200" cy="45" r="5" fill={TEACH_WARNING} />
        <text x="200" y="28" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>x=a+b=9</text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">|x−2|=7 → 2&apos;ye uzaklığı 7 olan iki nokta</text>
    </svg>
  );
}

/** 6 — |x|<a iç bölge, |x|>a dış bölge. */
export function InequalityInOutDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Mutlak değerli eşitsizlik bölgeleri">
      <line x1="20" y1="45" x2="260" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="100" cy="45" r="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <line x1="106" y1="45" x2="174" y2="45" stroke={TEACH_PRIMARY} strokeWidth="3" />
        <circle cx="180" cy="45" r="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
      </g>
      <text x="140" y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>|x|&lt;a → İÇ bölge</text>
      <g className={HOVER_HIGHLIGHT}>
        <line x1="25" y1="70" x2="94" y2="70" stroke={TEACH_WARNING} strokeWidth="3" />
        <line x1="186" y1="70" x2="255" y2="70" stroke={TEACH_WARNING} strokeWidth="3" />
      </g>
      <text x="140" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>|x|&gt;a → DIŞ bölge (iki kol)</text>
    </svg>
  );
}

/** 7 — İşaret analizi: x<3 iken |x−3|=3−x (ters işaretle çıkar). */
export function SignAnalysisDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="İşaret analizi">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">x &lt; 3 (x−3 negatif)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="50" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          |x−3| = −(x−3) = 3−x
        </text>
      </g>
      <text x="130" y="75" textAnchor="middle" className="fill-current text-xs text-muted-foreground">
        İçi negatifse dışarı TERS işaretle çıkar
      </text>
    </svg>
  );
}

/** 8 — |x−3|+|x+2| toplamının minimum değeri: iki nokta arası mesafe. */
export function MinDistanceSumDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Toplam mesafenin minimumu">
      <line x1="20" y1="45" x2="240" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="70" cy="45" r="5" fill={TEACH_PRIMARY} />
        <text x="70" y="28" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>−2</text>
        <circle cx="190" cy="45" r="5" fill={TEACH_WARNING} />
        <text x="190" y="28" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>3</text>
        <line x1="70" y1="60" x2="190" y2="60" stroke={TEACH_SUCCESS} strokeWidth="2" />
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-xs" style={{ fill: TEACH_SUCCESS }}>
        x, aralarındayken toplam=uzaklık=5 (minimum)
      </text>
    </svg>
  );
}
