import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-06 Basit Eşitsizlikler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Eşitsizlik sembolleri ve sayı doğrusunda gösterimi (x>3). */
export function InequalityBasicDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Eşitsizlik gösterimi">
      <line x1="20" y1="45" x2="240" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="120" cy="45" r="6" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <line x1="126" y1="45" x2="235" y2="45" stroke={TEACH_PRIMARY} strokeWidth="3" />
        <text x="120" y="65" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>3</text>
      </g>
      <text x="180" y="30" textAnchor="middle" className="fill-current text-xs text-muted-foreground">x &gt; 3 (boş daire: 3 dahil değil)</text>
    </svg>
  );
}

/** 2 — Negatifle çarpınca yön dönüşü: x>3 iken −x<−3 (sayı doğrusunda ayna). */
export function NegativeFlipDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Negatifle çarpınca yön dönüşü">
      <line x1="20" y1="30" x2="260" y2="30" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="140" cy="30" r="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <line x1="146" y1="30" x2="255" y2="30" stroke={TEACH_PRIMARY} strokeWidth="3" />
      </g>
      <text x="140" y="18" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>x&gt;3</text>

      <text x="140" y="55" textAnchor="middle" className="fill-current text-lg">↓ ×(−1)</text>

      <line x1="20" y1="80" x2="260" y2="80" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="140" cy="80" r="5" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <line x1="25" y1="80" x2="134" y2="80" stroke={TEACH_WARNING} strokeWidth="3" />
      </g>
      <text x="140" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>−x&lt;−3 (yön DÖNDÜ)</text>
    </svg>
  );
}

/** 3 — Taraf tarafa toplama (serbest) vs çıkarma (yasak, −1 ile çevrilir). */
export function SideBySideDiagram() {
  return (
    <svg viewBox="0 0 280 130" className="h-auto w-full max-w-md text-foreground" aria-label="Taraf tarafa işlemler">
      <text x="10" y="20" className="fill-current text-sm">2 &lt; x &lt; 5</text>
      <text x="10" y="42" className="fill-current text-sm">1 &lt; y &lt; 3</text>
      <line x1="10" y1="52" x2="200" y2="52" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="72" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>Toplama: 3 &lt; x+y &lt; 8 ✓</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="100" className="text-sm font-medium" style={{ fill: TEACH_DANGER }}>Çıkarma: doğrudan YAPILAMAZ ✗</text>
      </g>
      <text x="10" y="120" className="fill-current text-xs text-muted-foreground">Önce −y için −3&lt;−y&lt;−1 yaz, sonra topla: −1&lt;x−y&lt;4</text>
    </svg>
  );
}

/** 4 — Çarpım aralığı: uç değerlerin dört çarpımı denenir. */
export function ProductRangeDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Çarpım aralığı">
      <text x="10" y="18" className="fill-current text-xs text-muted-foreground">x∈(−2,3), y∈(1,4) → dört uç çarpımı:</text>
      <g className={HOVER_HIGHLIGHT}>
        {["(−2)(1)=−2", "(−2)(4)=−8", "(3)(1)=3", "(3)(4)=12"].map((t, i) => (
          <text key={t} x={10 + (i % 2) * 130} y={40 + Math.floor(i / 2) * 25} className="fill-current text-xs">
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="100" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
        En küçük −8, en büyük 12 → x·y∈(−8,12)
      </text>
    </svg>
  );
}

/** 5 — Kare alma: aralık 0 içeriyorsa x² için alt sınır 0'dır. */
export function SquareRangeDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kare aralığı ve 0 sınırı">
      <line x1="20" y1="35" x2="240" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="90" cy="35" r="5" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <line x1="95" y1="35" x2="155" y2="35" stroke={TEACH_WARNING} strokeWidth="3" />
        <circle cx="160" cy="35" r="5" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
      </g>
      <text x="90" y="22" textAnchor="middle" className="text-xs" style={{ fill: TEACH_WARNING }}>−2</text>
      <text x="160" y="22" textAnchor="middle" className="text-xs" style={{ fill: TEACH_WARNING }}>3</text>
      <text x="125" y="55" textAnchor="middle" className="fill-current text-xs text-muted-foreground">x ∈ (−2, 3) — 0&apos;ı içeriyor</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="125" textLength="242" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          x² ∈ [0, 9) — alt sınır 0&apos;dır, (−2)²=4 DEĞİL
        </text>
      </g>
    </svg>
  );
}

/** 6 — Açık/kapalı aralık gösterimi ve tam sayı sayma (b−a−1). */
export function IntervalNotationDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Aralık gösterimi ve tam sayı sayma">
      <line x1="20" y1="40" x2="260" y2="40" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="60" cy="40" r="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <text x="60" y="25" textAnchor="middle" className="text-xs" style={{ fill: TEACH_PRIMARY }}>3</text>
        {[4, 5, 6, 7, 8, 9].map((n, i) => (
          <circle key={n} cx={90 + i * 25} cy="40" r="4" fill={TEACH_SUCCESS} />
        ))}
        <circle cx="240" cy="40" r="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <text x="240" y="25" textAnchor="middle" className="text-xs" style={{ fill: TEACH_PRIMARY }}>10</text>
      </g>
      <text x="150" y="65" textAnchor="middle" className="fill-current text-xs text-muted-foreground">
        3&lt;x&lt;10 → 6 tam sayı (4,5,6,7,8,9) = 10−3−1
      </text>
      <text x="150" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">(a,b)=uçlar hariç · [a,b]=uçlar dahil</text>
    </svg>
  );
}

/** 7 — Pozitif tarafta ters alma yön döndürür: 0<x<y → 1/x>1/y. */
export function ReciprocalFlipDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Ters alma yön dönüşü">
      <text x="60" y="25" textAnchor="middle" className="fill-current text-sm">0 &lt; x &lt; y</text>
      <text x="130" y="25" textAnchor="middle" className="fill-current text-lg">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="205" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          1/x &gt; 1/y
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-xs text-muted-foreground">
        Küçük sayının tersi BÜYÜK olur (yön döner)
      </text>
      <text x="130" y="75" textAnchor="middle" className="fill-current text-xs">örn: 2&lt;4 iken 1/2&gt;1/4</text>
    </svg>
  );
}
