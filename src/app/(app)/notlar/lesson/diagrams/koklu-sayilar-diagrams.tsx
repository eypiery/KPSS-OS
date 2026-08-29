import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-09 Köklü Sayılar için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Kök tanımı: çift dereceli kök a≥0 ister, tek dereceli serbesttir. */
export function RootDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök tanımı ve kısıtlar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          √(−8) → reelde TANIMSIZ
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çift dereceli kökün içi negatif olamaz</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ³√(−8) = −2
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tek dereceli kök negatif sayıdan alınabilir</text>
    </svg>
  );
}

/** 2 — Çarpma/bölme kök altında birleşir: √2·√8=√16=4. */
export function RootMultiplicationDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Kökte çarpma birleşimi">
      <text x="60" y="30" textAnchor="middle" className="fill-current text-base">√2 · √8</text>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-lg">=</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="190" y="30" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          √16
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">içler çarpılıp TEK kök altına alınır (2·8)</text>
      <text x="130" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>√16 = 4</text>
    </svg>
  );
}

/** 3 — Toplama istisnası: aynı kök içi toplanır, farklı kök içi toplanamaz. */
export function AdditionExceptionRootDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Kökte toplama istisnası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          2√3 + 5√3 = 7√3
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kök içleri AYNI (√3) → katsayılar toplanır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          √2 + √3 ≠ √5
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kök içleri FARKLI → birleştirilemez</text>
    </svg>
  );
}

/** 4 — Kök dışına çıkarma / içeri alma: tam kare çarpan ayırma. */
export function RootSimplificationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök dışına çıkarma ve içeri alma">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          √48 = √(16·3) = 4√3
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">16 tam kare olduğundan dışarı çıkar (√16=4)</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          5√2 = √50 (ters yön)
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">katsayı, karesi alınarak içeri girer (5²=25)</text>
    </svg>
  );
}

/** 5 — Karşılaştırma: hepsi kök içine alınır. */
export function ComparisonRootDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Köklü sayı karşılaştırma">
      <text x="65" y="25" textAnchor="middle" className="fill-current text-sm">3√2</text>
      <text x="195" y="25" textAnchor="middle" className="fill-current text-sm">2√5</text>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-lg">↓ hepsi kök içine</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>√18</text>
        <text x="195" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>√20</text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>20&gt;18 → 2√5 &gt; 3√2</text>
    </svg>
  );
}

/** 6 — Kesirli üs köprüsü: ⁿ√(aᵐ)=a^(m/n). */
export function FractionalExponentDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesirli üs köprüsü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="28" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          ⁿ√(aᵐ) = a^(m/n)
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kök derecesi payda, üs pay olur</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          √a·⁴√a = a^(1/2)·a^(1/4) = a^(3/4)
        </text>
      </g>
      <text x="130" y="97" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">farklı dereceli kökler üs kurallarıyla birleşir</text>
    </svg>
  );
}

/** 7 — Payda rasyonelleştirme: tek terim ve eşlenikli iki terim. */
export function RationalizeDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Payda rasyonelleştirme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          1/√5 = √5/5
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">pay ve payda √5 ile çarpılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1/(√5−√3) = (√5+√3)/2
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki terimli paydada EŞLENİKLE çarpılır</text>
    </svg>
  );
}

/** 8 — Eşlenik işareti tuzağı: doğru (ters işaret) vs yanlış (aynı işaret). */
export function ConjugateSignTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Eşlenik işareti tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (√5−√3)(√5+√3) = 5−3 = 2
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TERS işaretle çarpınca kök yok olur</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          (√5−√3)(√5−√3) ≠ köksüz
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">AYNI işaretle çarpmak paydayı köksüzleştirmez</text>
    </svg>
  );
}

/** 9 — Tam kareye tamamlama: √(12k) tam sayı için en küçük k. */
export function PerfectSquareCompletionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Tam kareye tamamlama">
      <text x="130" y="22" textAnchor="middle" className="fill-current text-sm">12 = 2² · 3</text>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tam kare olmak için eksik çarpan: 3</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          12 · 3 = 36 = 6²
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>√(12·3) = 6 → k = 3</text>
    </svg>
  );
}
