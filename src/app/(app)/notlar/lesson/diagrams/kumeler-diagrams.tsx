import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-14 Kümeler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Küme, eleman ve alt küme ilişkisi: a∈A, {a}⊆A. */
export function SetSubsetDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Küme, eleman ve alt küme ilişkisi">
      <ellipse cx="130" cy="50" rx="100" ry="42" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text x="130" y="18" textAnchor="middle" className="fill-current text-xs text-muted-foreground">A = {"{a, b, c}"}</text>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="100" cy="55" r="4" fill={TEACH_PRIMARY} />
        <text x="100" y="72" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>a ∈ A</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="175" y="60" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>{"{a}"} ⊆ A</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">eleman İÇİNDE, alt küme KAPSANIR — ∅ her kümenin alt kümesidir</text>
    </svg>
  );
}

/** 2 — Alt küme sayısı: {a,b} kümesinin 4 (2²) alt kümesi. */
export function SubsetCountDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Alt küme sayısı formülü">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">{"{a, b}"} kümesinin alt kümeleri</text>
      <g className={HOVER_HIGHLIGHT}>
        {["∅", "{a}", "{b}", "{a,b}"].map((t, i) => (
          <text key={t} x={45 + i * 60} y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="68" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">2 elemanlı küme → 4 alt küme</text>
      <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>2ⁿ = 2² = 4</text>
    </svg>
  );
}

/** 3 — Alt küme (2ⁿ) vs öz alt küme (2ⁿ−1): kendisi hariç. */
export function ProperSubsetDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Alt küme ve öz alt küme farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Alt küme sayısı: 2ⁿ (kendisi DAHİL)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">{"{a,b}"} için: ∅,{"{a}"},{"{b}"},{"{a,b}"} → 4 tanesi</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Öz alt küme sayısı: 2ⁿ−1 (kendisi HARİÇ)
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnızca {"{a,b}"} (kümenin kendisi) çıkarılır, ∅ yine dahildir</text>
    </svg>
  );
}

/** 4 — Küme işlemleri: birleşim, kesişim, fark, tümleyen. */
export function SetOperationsDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Küme işlemleri">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="100" cy="55" r="38" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <circle cx="150" cy="55" r="38" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="80" y="58" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>A</text>
        <text x="170" y="58" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>B</text>
        <text x="125" y="58" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>A∩B</text>
      </g>
      <text x="130" y="15" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">A∪B: ikisi de (veya) · A∩B: ortak (ve)</text>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">A\B: A&apos;da olup B&apos;de olmayan · A&apos;: evrenselde A dışı</text>
    </svg>
  );
}

/** 5 — De Morgan kuralları: (A∪B)'=A'∩B'. */
export function DeMorganDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="De Morgan kuralları">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="28" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          (A∪B)&apos; = A&apos; ∩ B&apos;
        </text>
      </g>
      <text x="130" y="45" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tümleyen alınca ∪ → ∩ olur</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          (A∩B)&apos; = A&apos; ∪ B&apos;
        </text>
      </g>
    </svg>
  );
}

/** 6 — Eleman sayısı formülü: kesişimin çift sayımı ve çıkarılması. */
export function InclusionExclusionDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Eleman sayısı formülü">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="100" cy="45" r="36" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <circle cx="145" cy="45" r="36" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="122" y="48" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_DANGER }}>2 kez sayıldı</text>
      </g>
      <text x="122" y="90" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
        s(A∪B) = s(A)+s(B)−s(A∩B)
      </text>
      <text x="122" textLength="236" lengthAdjust="spacingAndGlyphs" y="103" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesişim s(A) VE s(B) içinde zaten sayılı — bir kez çıkarılır</text>
    </svg>
  );
}

/** 7 — Birleşim formülünde işaret hatası: kesişim çıkarılır, eklenmez. */
export function UnionFormulaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Birleşim formülü işaret tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          s(A∪B) = s(A)+s(B) − s(A∩B)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesişim ÇIKARILIR (fazladan sayıldığı için)</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          s(A)+s(B)+s(A∩B) YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">eklemek kesişimi üç kez saymak demektir</text>
    </svg>
  );
}

/** 8 — Üç küme formülü: tekli topla, ikili çıkar, üçlü ekle. */
export function ThreeSetFormulaDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Üç küme eleman sayısı formülü">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="95" cy="45" r="32" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <circle cx="130" cy="45" r="32" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <circle cx="112" cy="72" r="32" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
      </g>
      <text x="130" y="15" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">A, B, C üç kümesi</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>
        s(A)+s(B)+s(C)−s(A∩B)−s(A∩C)−s(B∩C)+s(A∩B∩C)
      </text>
    </svg>
  );
}

/** 9 — Venn bölge dili: yalnız A, en az biri, hiçbiri, tam olarak biri. */
export function VennRegionLanguageDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Venn bölge dili">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>yalnız A: s(A)−s(A∩B)</text>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>en az biri: s(A∪B)</text>
      </g>
      <line x1="20" y1="40" x2="240" y2="40" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" textLength="122" lengthAdjust="spacingAndGlyphs" y="65" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>hiçbiri: evrensel−s(A∪B)</text>
        <text x="195" textLength="122" lengthAdjust="spacingAndGlyphs" y="65" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>tam olarak biri: s(A∪B)−s(A∩B)</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çözümde en içteki (üçlü kesişim) bölgeden dışa doğru doldurulur</text>
    </svg>
  );
}
