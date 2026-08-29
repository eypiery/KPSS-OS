import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-08 Üslü Sayılar için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — aⁿ tanımı: tekrarlı çarpım, taban/üs etiketleri. */
export function PowerDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü sayı tanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="60" y="45" textAnchor="middle" className="text-2xl font-semibold" style={{ fill: TEACH_PRIMARY }}>
          2
        </text>
        <text x="76" y="30" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          3
        </text>
      </g>
      <text x="60" y="70" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">taban</text>
      <text x="90" y="15" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üs</text>
      <text x="120" y="45" textAnchor="middle" className="fill-current text-lg">=</text>
      <text x="190" y="45" textAnchor="middle" className="fill-current text-base">2 · 2 · 2</text>
      <text x="190" y="65" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">3 tane 2 çarpımı</text>
      <text x="130" y="90" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>2³ = 8</text>
    </svg>
  );
}

/** 2 — Çarpma kuralı: 2³·2² faktörlerin birleşmesiyle 2⁵. */
export function MultiplicationRuleDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Üslü çarpma kuralı">
      <text x="70" y="25" textAnchor="middle" className="fill-current text-sm">2³ = 2·2·2</text>
      <text x="210" y="25" textAnchor="middle" className="fill-current text-sm">2² = 2·2</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="55" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          2³·2² = 2·2·2·2·2
        </text>
      </g>
      <text x="140" y="78" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">5 tane 2 çarpımı (3+2)</text>
      <text x="140" y="95" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>2³·2² = 2⁵</text>
    </svg>
  );
}

/** 3 — Bölme kuralı: 2⁵/2² sadeleşen faktörler. */
export function DivisionRuleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü bölme kuralı">
      <text x="130" y="25" textAnchor="middle" className="fill-current text-sm">2⁵ / 2² = (2·2·2·2·2) / (2·2)</text>
      <g className={HOVER_HIGHLIGHT}>
        <line x1="90" y1="35" x2="100" y2="55" stroke={TEACH_DANGER} strokeWidth="1.5" />
        <line x1="110" y1="35" x2="120" y2="55" stroke={TEACH_DANGER} strokeWidth="1.5" />
        <text x="130" y="70" textAnchor="middle" className="fill-current text-xs text-muted-foreground">2 çift sadeleşir, geriye 3 tane 2 kalır</text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>2⁵/2² = 2³ (5−2)</text>
    </svg>
  );
}

/** 4 — Kuvvetin kuvveti ve dağılma: (2³)² ve (2·3)². */
export function PowerOfPowerDiagram() {
  return (
    <svg viewBox="0 0 280 110" className="h-auto w-full max-w-md text-foreground" aria-label="Kuvvetin kuvveti ve dağılma">
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          (2³)² = 2³·2³ = 2⁶
        </text>
      </g>
      <text x="140" y="45" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üsler ÇARPILIR (3·2)</text>
      <line x1="20" y1="58" x2="260" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          (2·3)² = 2²·3²
        </text>
      </g>
      <text x="140" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üs, çarpımın HER İKİ tabanına dağılır</text>
    </svg>
  );
}

/** 5 — Toplama istisnası: 2ⁿ+2ⁿ ortak parantez, 2²ⁿ DEĞİL. */
export function AdditionExceptionDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü toplama istisnası">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="40" y="15" width="70" height="26" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="75" y="32" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>2ⁿ</text>
        <text x="120" y="32" textAnchor="middle" className="fill-current text-sm">+</text>
        <rect x="130" y="15" width="70" height="26" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="165" y="32" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>2ⁿ</text>
      </g>
      <text x="130" y="60" textAnchor="middle" className="fill-current text-lg">↓ ortak parantez</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          2·2ⁿ = 2ⁿ⁺¹
        </text>
      </g>
      <text x="130" y="103" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>2²ⁿ DEĞİL — üsler toplamada toplanmaz</text>
    </svg>
  );
}

/** 6 — Negatif üs: 2⁻³ = 1/2³, ters çevirme oku. */
export function NegativeExponentDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Negatif üs">
      <text x="60" y="45" textAnchor="middle" className="fill-current text-base">2⁻³</text>
      <text x="130" y="45" textAnchor="middle" className="fill-current text-lg">=</text>
      <g className={HOVER_HIGHLIGHT}>
        <line x1="175" y1="45" x2="225" y2="45" stroke="currentColor" strokeWidth="1.5" />
        <text x="200" y="35" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>1</text>
        <text x="200" y="58" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>2³</text>
      </g>
      <text x="130" y="78" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">negatif üs tersini alır — sayının İŞARETİNİ değiştirmez</text>
    </svg>
  );
}

/** 7 — İşaret ayrımı: (−2)⁴ vs −2⁴. */
export function SignDistinctionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü sayılarda işaret ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (−2)⁴ = 16
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">parantez taban (−2)&apos;yi kapsar, çift üs → pozitif</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_DANGER }}>
          −2⁴ = −16
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">parantez yok, üs yalnız 2&apos;ye işler, sonra eksi eklenir</text>
    </svg>
  );
}

/** 8 — Üslü denklem: aˣ=aʸ → x=y, özel taban dalları. */
export function ExponentialEquationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü denklem çözümü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          aˣ = aʸ → x = y
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">koşul: a≠0, a≠1, a≠−1</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        {["a=0", "a=1", "a=−1"].map((t, i) => (
          <text key={t} x={60 + i * 75} y="75" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="93" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">taban bilinmiyorsa bu 3 özel değer AYRICA denenir</text>
    </svg>
  );
}

/** 9 — Karşılaştırma: 2¹⁵ vs 3¹⁰, ortak üste (5) indirgeme. */
export function ComparisonDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü sayı karşılaştırma">
      <text x="65" y="25" textAnchor="middle" className="fill-current text-sm">2¹⁵</text>
      <text x="195" y="25" textAnchor="middle" className="fill-current text-sm">3¹⁰</text>
      <text x="130" y="45" textAnchor="middle" className="fill-current text-lg">↓ ortak üs = 5</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>(2³)⁵=8⁵</text>
        <text x="195" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>(3²)⁵=9⁵</text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>9&gt;8 → 3¹⁰ &gt; 2¹⁵</text>
    </svg>
  );
}

/** 10 — Birler basamağı periyodu: 7'nin döngüsü ve mod okuma. */
export function UnitsDigitCycleDiagram() {
  return (
    <svg viewBox="0 0 280 110" className="h-auto w-full max-w-md text-foreground" aria-label="Birler basamağı periyodu">
      <g className={HOVER_HIGHLIGHT}>
        {["7¹→7", "7²→9", "7³→3", "7⁴→1"].map((t, i) => (
          <text key={t} x={35 + i * 70} y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <text x="140" y="45" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">periyot 4, sonra döngü baştan başlar (7⁵→7 ...)</text>
      <line x1="20" y1="58" x2="260" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          7¹⁰⁰: 100÷4 kalan 0 → son eleman
        </text>
      </g>
      <text x="140" y="98" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>birler basamağı = 1</text>
    </svg>
  );
}
