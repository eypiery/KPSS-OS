import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-19 Doğruda ve Açılar için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Açı türleri: dar, dik, geniş, doğru, tam. */
export function AngleTypesDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Açı türleri">
      <g className={HOVER_HIGHLIGHT}>
        {[
          ["Dar", "0°–90°", TEACH_PRIMARY],
          ["Dik", "90°", TEACH_SUCCESS],
          ["Geniş", "90°–180°", TEACH_WARNING],
        ].map(([label, range, color], i) => (
          <g key={label as string}>
            <text x={45 + i * 90} y="30" textAnchor="middle" className="text-xs font-semibold" style={{ fill: color }}>
              {label}
            </text>
            <text x={45 + i * 90} y="46" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
              {range}
            </text>
          </g>
        ))}
      </g>
      <line x1="20" y1="58" x2="260" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="80" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>Doğru: 180°</text>
        <text x="200" y="80" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>Tam: 360°</text>
      </g>
    </svg>
  );
}

/** 2 — Tümler ve bütünler açılar: toplamı 90° vs 180°. */
export function ComplementarySupplementaryDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tümler ve bütünler açılar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          TÜMLER: a + b = 90°
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">örn: 30° ve 60° birbirinin tümleridir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          BÜTÜNLER: a + b = 180°
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">örn: 110° ve 70° birbirinin bütünüdür</text>
    </svg>
  );
}

/** 3 — Tümler vs bütünler karıştırma tuzağı. */
export function ComplementSupplementTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tümler ve bütünler karıştırma tuzağı">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">Bir açı 40°, tümler açısı kaçtır?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          90−40 = 50° DOĞRU (tümler → 90&apos;dan çıkar)
        </text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          180−40 = 140° YANLIŞ (bu bütünler açı olurdu)
        </text>
      </g>
    </svg>
  );
}

/** 4 — Ters açılar ve komşu açılar: kesişen doğrular. */
export function VerticalAdjacentAnglesDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Ters ve komşu açılar">
      <line x1="40" y1="30" x2="220" y2="90" stroke="currentColor" strokeWidth="1.5" />
      <line x1="40" y1="90" x2="220" y2="30" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="45" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>a</text>
        <text x="130" y="80" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>a</text>
        <text x="90" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>b</text>
        <text x="170" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>b</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="105" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ters açılar (karşılıklı a-a, b-b) EŞİT; komşular (a-b) BÜTÜNLER</text>
    </svg>
  );
}

/** 5 — Paralel doğrular ve kesen: yöndeş, ters, iç yan açılar. */
export function ParallelLinesTransversalDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Paralel doğrular ve kesen açıları">
      <line x1="20" y1="35" x2="240" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <line x1="20" y1="85" x2="240" y2="85" stroke="currentColor" strokeWidth="1.5" />
      <line x1="70" y1="15" x2="190" y2="105" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="105" y="28" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>F (yöndeş)</text>
        <text x="145" y="78" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>F (yöndeş)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="150" y="45" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>Z (iç ters)</text>
        <text x="105" y="95" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>Z (iç ters)</text>
      </g>
      <text x="130" y="118" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yöndeş(F) eşit, iç ters(Z) eşit, iç yan bütünler</text>
    </svg>
  );
}

/** 6 — Yöndeş (eşit) vs iç yan (bütünler) karşılaştırması. */
export function CorrespondingVsInteriorTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Yöndeş ve iç yan açı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Yöndeş açılar (F) → EŞİT
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesenin aynı tarafında, doğruların aynı konumunda</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          İç yan açılar → BÜTÜNLER (180°)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki paralelin ARASINDA, kesenin AYNI tarafında</text>
    </svg>
  );
}

/** 7 — Zigzag kuralı: kırık çizgide paralel çizerek açı taşıma. */
export function ZigzagRuleDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Zigzag kuralı">
      <line x1="20" y1="25" x2="240" y2="25" stroke="currentColor" strokeWidth="1.5" />
      <line x1="20" y1="95" x2="240" y2="95" stroke="currentColor" strokeWidth="1.5" />
      <path d="M 40 25 L 120 60 L 60 95" stroke={TEACH_PRIMARY} strokeWidth="1.5" fill="none" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="70" y1="60" x2="170" y2="60" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <text x="150" y="55" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>ara paralel çizilir</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="108" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kırılma noktasından paralel çizilir; bir yöndeki açılar toplamı diğer yöne eşit</text>
    </svg>
  );
}

/** 8 — Açıortay vs kenarortay: açıyı bölen vs kenarı bölen. */
export function AngleBisectorVsMedianDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Açıortay ve kenarortay farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Açıortay: AÇIYI iki eş parçaya böler
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">karşı kenarı eşit parçalara bölmesi gerekmez</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Kenarortay: KENARI iki eş parçaya böler
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üçgenin bir köşesinden karşı kenarın orta noktasına gider</text>
    </svg>
  );
}

/** 9 — Saat probleminde açı: yelkovan ve akrebin dakikadaki hızı. */
export function ClockAngleDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Saatte akrep-yelkovan açısı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Yelkovan: dakikada 6°
        </text>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Akrep: dakikada 0,5°
        </text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="fill-current text-xs">iki ibre arasındaki açı, hız farkı (5,5°/dk) ile hesaplanır</text>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">açı sorularının özel bir uygulaması</text>
    </svg>
  );
}
