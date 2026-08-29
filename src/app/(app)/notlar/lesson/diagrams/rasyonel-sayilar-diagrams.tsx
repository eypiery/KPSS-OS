import { HOVER_HIGHLIGHT, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-05 Rasyonel Sayılar için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Basit, bileşik ve tam sayılı kesir türleri (daire dilimleriyle). */
export function FractionTypesDiagram() {
  return (
    <svg viewBox="0 0 280 110" className="h-auto w-full max-w-md text-foreground" aria-label="Kesir türleri">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="45" cy="40" r="30" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <path d="M 45 40 L 45 10 A 30 30 0 0 1 68 55 Z" fill={TEACH_PRIMARY} fillOpacity="0.25" />
        <text x="45" y="85" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>3/4 (basit)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="140" cy="40" r="30" fill={TEACH_WARNING} fillOpacity="0.25" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="140" y="45" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>+</text>
        <circle cx="185" cy="40" r="12" fill={TEACH_WARNING} fillOpacity="0.25" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="162" y="85" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>5/4 (bileşik)</text>
      </g>
      <text x="240" y="40" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>1 2/3</text>
      <text x="240" y="85" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>(tam sayılı)</text>
    </svg>
  );
}

/** 2 — Dört işlem özeti: toplama-çıkarma (EKOK), çarpma (düz), bölme (ters çevir). */
export function FourOperationsDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesirlerde dört işlem">
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="25" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>Topla/Çıkar</text>
      </g>
      <text x="10" y="45" className="fill-current text-xs text-muted-foreground">paydaları EKOK&apos;ta eşitle</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="75" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>Çarp</text>
      </g>
      <text x="10" y="95" className="fill-current text-xs text-muted-foreground">pay×pay / payda×payda (önce sadeleştir)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="120" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>Böl</text>
      </g>
      <text x="150" textLength="102" lengthAdjust="spacingAndGlyphs" y="120" className="fill-current text-xs text-muted-foreground">ikinciyi ters çevir, çarp</text>
    </svg>
  );
}

/** 3 — Aynı paya sahip dilimler: payda küçükse dilim büyür (pasta sezgisi). */
export function PizzaSliceDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Payda büyüklüğü ile dilim ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="60" cy="45" r="35" fill="none" stroke={TEACH_SUCCESS} strokeWidth="2" />
        <path d="M 60 45 L 60 10 A 35 35 0 0 1 95 45 Z" fill={TEACH_SUCCESS} fillOpacity="0.3" />
      </g>
      <text x="60" y="95" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>1/4 (büyük dilim)</text>

      <g className={HOVER_HIGHLIGHT}>
        <circle cx="200" cy="45" r="35" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <path d="M 200 45 L 200 10 A 35 35 0 0 1 209 10.5 Z" fill={TEACH_WARNING} fillOpacity="0.3" />
      </g>
      <text x="200" y="95" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>1/8 (küçük dilim)</text>
    </svg>
  );
}

/** 4 — Pay-payda farkı eşit kesirlerde 1'e yakınlık: 3/4 < 4/5 < 5/6. */
export function CloseToOneDiagram() {
  const fractions = [
    { label: "3/4", pos: 0.75 },
    { label: "4/5", pos: 0.8 },
    { label: "5/6", pos: 0.833 },
  ];
  return (
    <svg viewBox="0 0 300 90" className="h-auto w-full max-w-md text-foreground" aria-label="1'e yakınlık sıralaması">
      <line x1="20" y1="45" x2="280" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="280" cy="45" r="5" fill={TEACH_SUCCESS} />
      <text x="280" y="65" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>1</text>
      {fractions.map((f) => (
        <g key={f.label} className={HOVER_HIGHLIGHT}>
          <circle cx={20 + f.pos * 260} cy="45" r="5" fill={TEACH_PRIMARY} />
          <text x={20 + f.pos * 260} y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>
            {f.label}
          </text>
        </g>
      ))}
      <text x="150" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
        1&apos;e en yakın olan (5/6) en büyüktür
      </text>
    </svg>
  );
}

/** 5 — Negatif kesirlerde sıralama pozitife göre TERSİNE döner. */
export function NegativeOrderDiagram() {
  return (
    <svg viewBox="0 0 300 90" className="h-auto w-full max-w-md text-foreground" aria-label="Negatif kesir sıralaması">
      <line x1="20" y1="45" x2="280" y2="45" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="80" cy="45" r="5" fill={TEACH_WARNING} />
        <text x="80" y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>−4/5</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="160" cy="45" r="5" fill={TEACH_PRIMARY} />
        <text x="160" y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>−3/4</text>
      </g>
      <text x="120" y="65" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
        −4/5 &lt; −3/4 (pozitifte 3/4&lt;4/5 idi, tersine döndü)
      </text>
    </svg>
  );
}

/** 6 — Devirli ondalığın kesre çevrimi: 0,3̄ = 3/9 = 1/3. */
export function RepeatingDecimalDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Devirli ondalık çevrimi">
      <text x="60" y="30" textAnchor="middle" className="fill-current text-lg">0,3̄</text>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-lg">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="200" y="30" textAnchor="middle" className="text-lg font-semibold" style={{ fill: TEACH_PRIMARY }}>3/9 = 1/3</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="55" textAnchor="middle" className="fill-current text-xs text-muted-foreground">
        Devreden basamak sayısı kadar 9 paydaya yazılır
      </text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          1,2̄ = (12−1)/9 = 11/9
        </text>
      </g>
    </svg>
  );
}

/** 7 — İki rasyonel sayı arasında sonsuz rasyonel: ortalamayla daralan aralık. */
export function DensityDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Rasyonel sayıların yoğunluğu">
      <line x1="20" y1="50" x2="260" y2="50" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="60" cy="50" r="5" fill={TEACH_PRIMARY} />
        <text x="60" y="35" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>1/4</text>
        <circle cx="220" cy="50" r="5" fill={TEACH_PRIMARY} />
        <text x="220" y="35" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>1/2</text>
        <circle cx="140" cy="50" r="5" fill={TEACH_WARNING} />
        <text x="140" y="70" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>ortalama: 3/8</text>
      </g>
      <text x="140" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
        Bu işlem sonsuz kez tekrarlanabilir → sonsuz rasyonel
      </text>
    </svg>
  );
}
