import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-16 Sayı Dizileri ve Örüntüler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Örüntü türü tanıma: fark sabit (aritmetik) vs oran sabit (geometrik). */
export function PatternTypeRecognitionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Örüntü türü tanıma">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          2, 5, 8, 11 → FARK sabit (+3) → Aritmetik
        </text>
      </g>
      <line x1="20" y1="38" x2="240" y2="38" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="58" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          2, 6, 18, 54 → ORAN sabit (×3) → Geometrik
        </text>
      </g>
      <line x1="20" y1="71" x2="240" y2="71" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          1, 4, 9, 16 → fark bile sabit değil → ikinci farka bak
        </text>
      </g>
    </svg>
  );
}

/** 2 — Aritmetik dizi genel terimi: adım adım fark ekleme. */
export function ArithmeticGeneralTermDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Aritmetik dizi genel terimi">
      <g className={HOVER_HIGHLIGHT}>
        {["a₁", "a₁+d", "a₁+2d", "a₁+3d"].map((t, i) => (
          <text key={t} x={40 + i * 60} y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">n. terime kadar (n−1) kez d eklenir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="75" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          aₙ = a₁ + (n−1)·d
        </text>
      </g>
    </svg>
  );
}

/** 3 — (n−1) çarpanı tuzağı: ilk terime fazladan d eklemek. */
export function OffByOneTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Aritmetik dizide n-1 tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          a₁ = a₁ + (1−1)·d = a₁ (doğru)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk terime HİÇ d eklenmez ((n−1)=0)</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          aₙ = a₁ + n·d YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">n kullanmak fazladan bir d ekler, (n−1) unutulmamalı</text>
    </svg>
  );
}

/** 4 — Aritmetik dizi toplamı: terim sayısı × uçların ortalaması. */
export function ArithmeticSumDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Aritmetik dizi toplam formülü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="28" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Sₙ = n·(a₁+aₙ)/2
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">terim sayısı × uçların ortalaması</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
          terim sayısı n = (son−ilk)/d + 1
        </text>
      </g>
    </svg>
  );
}

/** 5 — Geometrik örüntü: ardışık oran sabit, üstel büyüme. */
export function GeometricPatternDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Geometrik örüntü genel terimi">
      <g className={HOVER_HIGHLIGHT}>
        {["a₁", "a₁r", "a₁r²", "a₁r³"].map((t, i) => (
          <text key={t} x={40 + i * 60} y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her terim bir öncekinin r katıdır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="75" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          aₙ = a₁ · r^(n−1)
        </text>
      </g>
    </svg>
  );
}

/** 6 — Kare tabanlı örüntü: ilk farklar sabit değil, ikinci farklar sabit. */
export function SecondDifferenceDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kare tabanlı örüntüde ikinci fark">
      <g className={HOVER_HIGHLIGHT}>
        {["1", "4", "9", "16"].map((t, i) => (
          <text key={t} x={40 + i * 60} y="25" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <g className={HOVER_HIGHLIGHT}>
        {["+3", "+5", "+7"].map((t, i) => (
          <text key={t} x={70 + i * 60} y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
            {t}
          </text>
        ))}
      </g>
      <text x="130" y="62" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk farklar (3,5,7) SABİT DEĞİL — aritmetik değildir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ikinci farklar (5−3=2, 7−5=2) SABİT → kural n²
        </text>
      </g>
    </svg>
  );
}

/** 7 — Şekil örüntüsü: n. adımdaki nesne sayısı an+b kuralı. */
export function ShapePatternDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Şekil örüntüsü kuralı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">Adım 1: 3 kibrit, Adım 2: 5, Adım 3: 7</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>her adımda +2 (sabit artış → doğrusal)</text>
      </g>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          kural: 2n+1
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk birkaç terimle a ve b (an+b) çözülür</text>
    </svg>
  );
}

/** 8 — İki yönlü sorular: n. terimi bul vs kaçıncı terim olduğunu bul. */
export function TwoWayQuestionDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Örüntüde iki yönlü soru tipi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;10. terim kaçtır?&quot; → n yerine 10 koy
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kuralı n=10 ile hesapla</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;77 kaçıncı terim?&quot; → kuralı 77&apos;ye eşitle
        </text>
      </g>
      <text x="130" y="93" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bu kez n bilinmiyor, denklemden çözülür</text>
    </svg>
  );
}
