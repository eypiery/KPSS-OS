import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-18 Fonksiyonlar ve İşlem için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Fonksiyon tanımı ve görüntü hesabı: f(x)=2x+3 → f(4)=11. */
export function FunctionDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Fonksiyon tanımı ve görüntü hesabı">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">f(x) = 2x + 3</text>
      <text x="130" y="40" textAnchor="middle" className="fill-current text-lg">↓ x yerine 4 yaz</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>f(4) = 2·4 + 3</text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>f(4) = 11</text>
    </svg>
  );
}

/** 2 — Fonksiyon vs bağıntı: bir girdiye iki çıktı fonksiyon değildir. */
export function FunctionVsRelationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Fonksiyon ve bağıntı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Her girdi → TEK çıktı = FONKSİYON
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">x=2 yalnızca bir y değerine gider</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Bir girdi → İKİ çıktı = FONKSİYON DEĞİL
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">x=2 hem y=3 hem y=5 veriyorsa bağıntıdır, fonksiyon değil</text>
    </svg>
  );
}

/** 3 — Katsayı bulma: f(x)=ax+b, iki koşuldan a ve b. */
export function CoefficientFindingDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Fonksiyonda katsayı bulma">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">f(x)=ax+b; f(1)=5, f(2)=8</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>a+b=5</text>
        <text x="130" y="58" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>2a+b=8</text>
      </g>
      <text x="130" y="78" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki denklem çıkarılır: a=3, b=2</text>
      <text x="130" y="94" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>f(x)=3x+2</text>
    </svg>
  );
}

/** 4 — Bileşke fonksiyon: içten dışa, önce g sonra f. */
export function CompositeFunctionDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Bileşke fonksiyon uygulaması">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">(f∘g)(x) = f(g(x))</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>1. önce g(x)</text>
        <text x="190" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>2. sonra f(...)</text>
      </g>
      <text x="130" y="65" textAnchor="middle" className="fill-current text-lg">→</text>
      <text x="130" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">içteki fonksiyon önce hesaplanır (içten dışa)</text>
    </svg>
  );
}

/** 5 — f∘g vs g∘f: sıra sonucu değiştirir. */
export function CompositeOrderTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Bileşke fonksiyon sıra tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">f(x)=x+1, g(x)=2x</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>(f∘g)(3)=f(6)=7</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>(g∘f)(3)=g(4)=8</text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>7≠8 — sıra sonucu değiştirir</text>
    </svg>
  );
}

/** 6 — Tanımlı işlem: özel sembol kuralı, iç içe işlemde içten dışa. */
export function DefinedOperationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tanımlı işlem uygulaması">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">a∗b = a²+b tanımlı</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>3∗2 = 3²+2 = 11</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>2∗3 = 2²+3 = 7 (3∗2 ile FARKLI)</text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kural simetrik değilse değişme özelliği yoktur</text>
    </svg>
  );
}

/** 7 — Kaydırmalı görüntü tuzağı: f(x+1)'de x yerine tümüyle (x+1) yazılır. */
export function ShiftedInputTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kaydırmalı görüntü tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">f(x) = x² + 3, istenen: f(x+1)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          f(x+1) = (x+1)² + 3 DOĞRU
        </text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">x yerine TÜMÜYLE (x+1) yazılır</text>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>f(x)+1 = x²+3+1 YANLIŞ (farklı ifade)</text>
      </g>
    </svg>
  );
}
