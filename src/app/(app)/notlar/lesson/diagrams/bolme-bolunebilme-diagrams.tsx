import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-03 Bölme ve Bölünebilme için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Bölme algoritması: A = B×b + k, gruplar hâlinde bölünen. */
export function DivisionAlgorithmDiagram() {
  const groups = 3;
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Bölme algoritması">
      {Array.from({ length: groups }).map((_, g) => (
        <g key={g} className={HOVER_HIGHLIGHT}>
          <rect x={10 + g * 55} y="20" width="45" height="30" rx="5" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
          <text x={32 + g * 55} y="40" textAnchor="middle" className="text-xs" style={{ fill: TEACH_PRIMARY }}>B</text>
        </g>
      ))}
      <g className={HOVER_HIGHLIGHT}>
        <rect x="180" y="20" width="20" height="30" rx="5" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="190" y="40" textAnchor="middle" className="text-xs" style={{ fill: TEACH_WARNING }}>k</text>
      </g>
      <text x="100" y="70" textAnchor="middle" className="fill-current text-xs text-muted-foreground">3 tam grup (bölüm=3) + kalan</text>
      <text x="130" y="90" textAnchor="middle" className="text-xs font-medium">A = B×b + k</text>
    </svg>
  );
}

/** 2 — Kalan her zaman bölenden küçüktür: 0..B-1 aralığı. */
export function RemainderBoundDiagram() {
  const B = 7;
  return (
    <svg viewBox="0 0 300 80" className="h-auto w-full max-w-md text-foreground" aria-label="Kalanın sınırı">
      <line x1="10" y1="40" x2="290" y2="40" stroke="currentColor" strokeWidth="1.5" />
      {Array.from({ length: B + 1 }).map((_, i) => {
        const isValid = i < B;
        const color = isValid ? TEACH_SUCCESS : TEACH_DANGER;
        return (
          <g key={i} className={HOVER_HIGHLIGHT}>
            <circle cx={30 + i * 35} cy="40" r="5" fill={color} />
            <text x={30 + i * 35} y="60" textAnchor="middle" className="text-xs" style={{ fill: color }}>{i}</text>
          </g>
        );
      })}
      <text x="150" y="18" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
        Bölen=7 ise kalan yalnız 0-6 olabilir (7 asla kalan olamaz)
      </text>
    </svg>
  );
}

/** 3 — 2, 5, 10 kuralları: yalnızca son rakama bakılır. */
export function LastDigitRulesDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Son rakam kuralları">
      <text x="20" y="20" className="fill-current text-sm">3 8 4</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="55" y="6" width="20" height="20" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
      </g>
      <text x="130" textLength="122" lengthAdjust="spacingAndGlyphs" y="20" className="fill-current text-xs text-muted-foreground">← yalnız bu rakam kontrol edilir</text>
      <text x="20" y="55" className="fill-current text-xs">2 → son rakam çift (0,2,4,6,8)</text>
      <text x="20" y="75" className="fill-current text-xs">5 → son rakam 0 veya 5</text>
      <text x="20" y="95" className="fill-current text-xs">10 → son rakam 0</text>
    </svg>
  );
}

/** 4 — 4 (son 2 basamak) vs 8 (son 3 basamak); "çift=4'e bölünür" yanlışı (14 örneği). */
export function LastDigitsCompareDiagram() {
  return (
    <svg viewBox="0 0 280 130" className="h-auto w-full max-w-md text-foreground" aria-label="4 ve 8 kuralı karşılaştırması">
      <text x="60" y="18" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>4 → son 2 basamak</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="20" y="40" className="fill-current text-sm">5</text>
        <rect x="35" y="25" width="34" height="20" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <text x="52" y="40" textAnchor="middle" className="text-sm" style={{ fill: TEACH_PRIMARY }}>16</text>
      </g>
      <text x="60" textLength="112" lengthAdjust="spacingAndGlyphs" y="60" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">516 → 16, 4&apos;ün katı → bölünür</text>

      <text x="220" y="18" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>8 → son 3 basamak</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="170" y="40" className="fill-current text-sm">1</text>
        <rect x="185" y="25" width="55" height="20" rx="4" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="212" y="40" textAnchor="middle" className="text-sm" style={{ fill: TEACH_WARNING }}>216</text>
      </g>
      <text x="220" textLength="112" lengthAdjust="spacingAndGlyphs" y="60" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1216 → 216, 8&apos;in katı → bölünür</text>

      <line x1="10" y1="80" x2="270" y2="80" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
      <text x="140" textLength="272" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>
        14 çifttir ama 4&apos;e BÖLÜNMEZ (son 2 basamak 14, 4&apos;ün katı değil)
      </text>
    </svg>
  );
}

/** 5 — 3 ve 9 kuralı: rakam toplamı. */
export function DigitSumRuleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Rakam toplamı kuralı">
      <text x="60" y="20" textAnchor="middle" className="fill-current text-lg font-medium">4 5 3</text>
      <text x="150" y="20" textAnchor="middle" className="fill-current text-lg">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" textLength="72" lengthAdjust="spacingAndGlyphs" y="20" textAnchor="middle" className="text-lg font-semibold" style={{ fill: TEACH_PRIMARY }}>
          4+5+3=12
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-xs text-muted-foreground">12, 3&apos;ün katı (ama 9&apos;un katı değil)</text>
      <text x="130" y="75" textAnchor="middle" className="fill-current text-xs">453 → 3&apos;e bölünür, 9&apos;a bölünmez</text>
      <text x="130" y="93" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>
        Kalan da rakam toplamının kalanıdır
      </text>
    </svg>
  );
}

/** 6 — 6 kuralı: 2 VE 3'e bölünen kümelerin kesişimi. */
export function SixRuleDiagram() {
  return (
    <svg viewBox="0 0 240 140" className="h-auto w-full max-w-sm text-foreground" aria-label="6 ile bölünebilme">
      <circle cx="90" cy="70" r="60" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <circle cx="150" cy="70" r="60" fill="none" stroke={TEACH_WARNING} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <text x="60" y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>2&apos;ye bölünen</text>
      <text x="180" y="30" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>3&apos;e bölünen</text>
      <text x="120" y="75" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>6&apos;ya bölünen</text>
    </svg>
  );
}

/** 7 — 11 kuralı: sağdan başlayarak dönüşümlü +,− işaretli toplam. */
export function ElevenRuleDiagram() {
  const digits = ["3", "5", "2", "6"];
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="11 ile bölünebilme kuralı">
      {digits.map((d, i) => {
        const posFromRight = digits.length - 1 - i;
        const sign = posFromRight % 2 === 0 ? "+" : "−";
        const color = posFromRight % 2 === 0 ? TEACH_SUCCESS : TEACH_WARNING;
        return (
          <g key={i} className={HOVER_HIGHLIGHT}>
            <text x={40 + i * 45} y="30" textAnchor="middle" className="text-lg">{d}</text>
            <text x={40 + i * 45} y="55" textAnchor="middle" className="text-sm font-semibold" style={{ fill: color }}>
              {sign}
            </text>
          </g>
        );
      })}
      <text x="10" textLength="242" lengthAdjust="spacingAndGlyphs" y="90" className="fill-current text-xs text-muted-foreground">
        Sağdan başla: 6 −2 +5 −3 = 6 (11&apos;in katı değil → 3526 11&apos;e bölünmez)
      </text>
    </svg>
  );
}

/** 8 — Bileşik bölen: 12=3×4 (aralarında asal, geçerli) vs 12=2×6 (asal değil, geçersiz). */
export function CompositeDivisorDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Bileşik bölen ayrıştırma">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="25" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          12 = 3 × 4 ✓
        </text>
      </g>
      <text x="70" y="45" textAnchor="middle" className="fill-current text-xs text-muted-foreground">EBOB(3,4)=1 → geçerli</text>

      <line x1="130" y1="10" x2="130" y2="90" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />

      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="25" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_DANGER }}>
          12 = 2 × 6 ✗
        </text>
      </g>
      <text x="195" textLength="122" lengthAdjust="spacingAndGlyphs" y="45" textAnchor="middle" className="fill-current text-xs text-muted-foreground">EBOB(2,6)=2 → geçersiz</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="75" textAnchor="middle" className="fill-current text-xs">Yalnız ARALARINDA ASAL çarpanlarla test edilir</text>
    </svg>
  );
}

/** 9 — Ardışık iki/üç sayının çarpımı hazır sonuçları. */
export function ConsecutiveProductDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ardışık sayı çarpımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="30" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>n × (n+1)</text>
      </g>
      <text x="65" y="52" textAnchor="middle" className="fill-current text-xs text-muted-foreground">daima 2&apos;ye bölünür</text>

      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="30" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          n×(n+1)×(n+2)
        </text>
      </g>
      <text x="195" y="52" textAnchor="middle" className="fill-current text-xs text-muted-foreground">daima 6&apos;ya bölünür</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="fill-current text-xs">Ardışık sayılarda mutlaka bir çift, bazen bir 3&apos;ün katı bulunur</text>
    </svg>
  );
}
