import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-23 Analitik Geometri için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Koordinat düzlemi ve kadranlar. */
export function CoordinatePlaneDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Koordinat düzlemi ve kadranlar">
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="1" />
      <line x1="130" y1="10" x2="130" y2="100" stroke="currentColor" strokeWidth="1" />
      <text x="132" y="66" className="fill-current text-[10px] text-muted-foreground">O</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="185" y="32" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>I (+,+)</text>
        <text x="75" y="32" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>II (−,+)</text>
        <text x="75" y="88" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>III (−,−)</text>
        <text x="185" y="88" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>IV (+,−)</text>
      </g>
      <text x="130" y="106" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kadranlar saat yönünün TERSİNE sayılır (I→II→III→IV)</text>
    </svg>
  );
}

/** 2 — Kadran işaretleri karışıklığı: II vs IV. */
export function QuadrantSignTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kadran işaretleri karışıklığı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          II. bölge: x negatif, y POZİTİF
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sol ÜST bölge</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          IV. bölge: x POZİTİF, y negatif
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sağ ALT bölge — II ile ters işaretlidir</text>
    </svg>
  );
}

/** 3 — İki nokta arası uzaklık ve orta nokta. */
export function DistanceMidpointDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Uzaklık ve orta nokta formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          |AB| = √((x₂−x₁)² + (y₂−y₁)²)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Pisagor&apos;un koordinat düzlemindeki hâli</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Orta nokta = ((x₁+x₂)/2, (y₁+y₂)/2)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">koordinatların ayrı ayrı ortalaması</text>
    </svg>
  );
}

/** 4 — Doğrunun eğimi: m=Δy/Δx=tanα. */
export function SlopeDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğrunun eğimi">
      <line x1="30" y1="80" x2="220" y2="30" stroke={TEACH_PRIMARY} strokeWidth="2" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="30" y1="80" x2="220" y2="80" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <line x1="220" y1="80" x2="220" y2="30" stroke={TEACH_WARNING} strokeWidth="1" strokeDasharray="3 2" />
        <text x="125" y="93" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Δx (yatay)</text>
        <text x="232" textLength="20" lengthAdjust="spacingAndGlyphs" y="58" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Δy (dikey)</text>
      </g>
      <text x="130" y="15" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>m = Δy/Δx = tanα</text>
    </svg>
  );
}

/** 5 — Eğim 0 (yatay) vs tanımsız (dikey). */
export function SlopeZeroUndefinedTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Yatay ve dikey doğru eğim farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Yatay doğru → eğim = 0
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Δy=0 olduğundan m=0/Δx=0</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Dikey doğru → eğim TANIMSIZ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Δx=0 olduğundan payda sıfır, bölme tanımsız</text>
    </svg>
  );
}

/** 6 — Paralel ve dik doğrular: eğim eşit vs çarpım -1. */
export function ParallelPerpendicularSlopeDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Paralel ve dik doğrularda eğim">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Paralel doğrular: m₁ = m₂
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">eğimler birebir EŞİTTİR</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Dik doğrular: m₁ · m₂ = −1
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">eğimlerin çarpımı −1 (negatif ters)</text>
    </svg>
  );
}

/** 7 — Doğru denklemi ve eksen kesimleri. */
export function LineEquationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğru denklemi ve eksen kesimleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          y = mx + n
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">m: eğim, n: y eksenini kestiği nokta</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="78" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>x-ekseni kesimi: y=0 yaz</text>
        <text x="190" y="78" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>y-ekseni kesimi: x=0 yaz</text>
      </g>
    </svg>
  );
}

/** 8 — Ters çözüm teknikleri: orta noktadan uç bulma, dik eğim bulma. */
export function ReverseSolvingDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Ters çözüm teknikleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          orta nokta ve bir uç biliniyorsa
        </text>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>diğer uç = 2·orta − bilinen uç</text>
      </g>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          bir doğruya dik olan doğrunun eğimi
        </text>
        <text x="130" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>= −1/m (negatif ters)</text>
      </g>
    </svg>
  );
}
