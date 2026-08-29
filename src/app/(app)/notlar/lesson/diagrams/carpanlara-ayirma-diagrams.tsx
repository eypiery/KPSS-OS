import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-10 Çarpanlara Ayırma ve Özdeşlikler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Ortak çarpan parantezi: ab+ac=a(b+c). */
export function CommonFactorDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Ortak çarpan parantezi">
      <text x="130" y="28" textAnchor="middle" className="fill-current text-base">ab + ac</text>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-lg">↓ ortak çarpan a</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="115" y="75" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          a
        </text>
        <text x="140" y="75" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (b + c)
        </text>
      </g>
    </svg>
  );
}

/** 2 — Gruplandırma: dört terim ikişerli gruplanır, ortak çarpan (x+y). */
export function GroupingDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Gruplandırma yöntemi">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="15" y="12" width="80" height="24" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="55" y="29" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>ax + ay</text>
        <text x="105" y="29" textAnchor="middle" className="fill-current text-sm">+</text>
        <rect x="115" y="12" width="80" height="24" rx="4" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="155" y="29" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>bx + by</text>
      </g>
      <text x="140" textLength="272" lengthAdjust="spacingAndGlyphs" y="55" textAnchor="middle" className="fill-current text-lg">↓ her grup kendi ortak çarpanına ayrılır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>a(x+y)</text>
        <text x="140" y="85" textAnchor="middle" className="fill-current text-sm">+</text>
        <text x="190" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>b(x+y)</text>
      </g>
      <text x="140" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>= (a+b)(x+y)</text>
    </svg>
  );
}

/** 3 — Tam kare açılımı: geometrik alan modeliyle (a+b)²=a²+2ab+b². */
export function PerfectSquareDiagram() {
  return (
    <svg viewBox="0 0 220 120" className="h-auto w-full max-w-xs text-foreground" aria-label="Tam kare açılımı">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="20" y="10" width="90" height="90" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <rect x="110" y="10" width="60" height="90" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <rect x="20" y="10" width="150" height="60" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="65" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>a²</text>
        <text x="140" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>ab</text>
        <text x="65" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>ab</text>
        <text x="140" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>b²</text>
      </g>
      <text x="95" y="113" textAnchor="middle" className="fill-current text-xs">(a+b)² = a² + 2ab + b²</text>
    </svg>
  );
}

/** 4 — Eksik orta terim hatası: (a+b)² açılırken 2ab unutulması. */
export function MissingMiddleTermDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Eksik orta terim hatası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (a+b)² = a² + 2ab + b²
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğru açılım — orta terim (2ab) VAR</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          a² + b² YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">orta terim (2ab) unutulmuş — en yaygın açılım hatası</text>
    </svg>
  );
}

/** 5 — İki kare farkı: a²−b²=(a−b)(a+b). */
export function DifferenceOfSquaresDiagram() {
  return (
    <svg viewBox="0 0 260 80" className="h-auto w-full max-w-sm text-foreground" aria-label="İki kare farkı">
      <text x="60" y="35" textAnchor="middle" className="fill-current text-base">a² − b²</text>
      <text x="130" y="35" textAnchor="middle" className="fill-current text-lg">=</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="35" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          (a−b)(a+b)
        </text>
      </g>
      <text x="130" y="60" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki terim, ikisi de kare, aralarında EKSİ işareti</text>
    </svg>
  );
}

/** 6 — İki kare toplamı tuzağı: a²+b² ayrılmaz, yeniden yazılır. */
export function SumOfSquaresTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İki kare toplamı tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          a² + b² ÇARPANLARA AYRILAMAZ
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnızca a²−b² (fark) ayrılır, toplam değil</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          a² + b² = (a+b)² − 2ab
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çarpan değil, YENİDEN YAZIM (değer hesabı için)</text>
    </svg>
  );
}

/** 7 — Küp özdeşlikleri: a³±b³ işaret deseni. */
export function CubeIdentityDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Küp özdeşlikleri işaret deseni">
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          a³ − b³ = (a−b)(a² + ab + b²)
        </text>
      </g>
      <text x="140" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">birinci çarpan (−), ortadaki terim (+) — TERS</text>
      <line x1="20" y1="55" x2="260" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          a³ + b³ = (a+b)(a² − ab + b²)
        </text>
      </g>
      <text x="140" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">birinci çarpan (+), ortadaki terim (−) — TERS</text>
    </svg>
  );
}

/** 8 — Toplam-çarpım yöntemi: x²+5x+6=(x+2)(x+3). */
export function SumProductDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Toplam-çarpım yöntemi">
      <text x="130" y="22" textAnchor="middle" className="fill-current text-sm">x² + 5x + 6</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="48" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>çarpımı: 6</text>
        <text x="185" y="48" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>toplamı: 5</text>
      </g>
      <text x="130" y="68" textAnchor="middle" className="fill-current text-lg">↓ (2, 3)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="90" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (x+2)(x+3)
        </text>
      </g>
    </svg>
  );
}

/** 9 — Simetrik kalıplar ve hızlı hesap: a+1/a=k, 99²=(100−1)². */
export function SymmetricPatternDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Simetrik kalıplar ve hızlı hesap">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          a + 1/a = k → a² + 1/a² = k² − 2
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kare alınca 2 fazladan gelir, çıkarılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          99² = (100−1)² = 9801
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özdeşlik, büyük sayılarda hızlı hesap sağlar</text>
    </svg>
  );
}
