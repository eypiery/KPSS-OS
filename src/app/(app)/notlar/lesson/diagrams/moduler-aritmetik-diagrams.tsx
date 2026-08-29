import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-25 Modüler Aritmetik için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Modüler aritmetik tanımı: a≡b (mod m), kalan aralığı. */
export function ModularDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Modüler aritmetik tanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          a ≡ b (mod m) ⟺ a−b, m&apos;ye tam bölünür
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">a ve b&apos;nin m&apos;ye bölümünden kalanları AYNIDIR</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          kalan aralığı: 0 ≤ kalan &lt; m
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kalan asla m&apos;ye eşit olamaz (o zaman kalan 0&apos;dır)</text>
    </svg>
  );
}

/** 2 — Negatif sayıda kalan: -7 mod 5 = 3 (kalan pozitif alınır). */
export function NegativeModTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Negatif sayıda kalan tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          −7 = 5·(−2) + 3 → kalan = 3 DOĞRU
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kalan daima POZİTİF (0 ile m−1 arası) olmalı</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          −7 mod 5 = −2 YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">negatif kalan tamamlanır: −2+5=3</text>
    </svg>
  );
}

/** 3 — Toplama ve çarpmada mod indirgeme. */
export function ModAdditionMultiplicationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Modda toplama ve çarpma indirgeme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>
          (a+b) mod m = ((a mod m)+(b mod m)) mod m
        </text>
      </g>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="62" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          (a×b) mod m = ((a mod m)×(b mod m)) mod m
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>büyük sayılar önce küçültülür, sonra işlem yapılır</text>
    </svg>
  );
}

/** 4 — Üslü ifadelerde periyot: taban mod'a indirilir, üssün periyodu bulunur. */
export function ExponentPeriodDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Üslü ifadelerde mod periyodu">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">7¹⁰⁰&apos;ün 5&apos;e göre kalanı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>7≡2 (mod 5) → 2ⁿ&apos;in periyodu: 2,4,3,1 (periyot 4)</text>
      </g>
      <text x="130" y="62" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">100÷4 kalan 0 → dizinin son elemanı (1)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>7¹⁰⁰ mod 5 = 1</text>
      </g>
    </svg>
  );
}

/** 5 — Gün problemi: n gün sonra hangi gün, mod 7. */
export function DayProblemDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Gün probleminde mod 7">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="20" textAnchor="middle" className="fill-current text-sm">Bugün Pazartesi, 100 gün sonra hangi gün?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>100 mod 7 = 2 (7 günlük döngü)</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>Pazartesi&apos;den 2 gün ileri = Çarşamba</text>
      </g>
    </svg>
  );
}

/** 6 — Mod seçimi tuzağı: gün mod 7, saat mod 12. */
export function ModChoiceTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Devir probleminde mod seçimi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gün problemi → mod 7 (haftanın günü)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">7 günlük döngü</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Saat problemi → mod 12 (veya 24)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">problem türü modülü belirler, ikisi karıştırılmaz</text>
    </svg>
  );
}

/** 7 — 9/3'e bölme kısayolu: rakam toplamının kalanı. */
export function DigitSumShortcutDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="9'a bölme kalanı kısayolu">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">4578 sayısının 9&apos;a göre kalanı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>rakamlar toplamı: 4+5+7+8=24</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>24&apos;ün 9&apos;a göre kalanı=6 → 4578 mod 9=6</text>
      </g>
    </svg>
  );
}

/** 8 — Kalan sıfır tuzağı: devir başlangıç noktasına döner. */
export function ZeroRemainderTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kalan sıfır çıktığında devir">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">Bugün Salı, 14 gün sonra hangi gün?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>14 mod 7 = 0</text>
      </g>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>kalan 0 → BAŞLANGIÇ gününe döner: yine Salı</text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kalan 0 &quot;hiç ilerleme yok&quot; değil, &quot;tam devir&quot; demektir</text>
    </svg>
  );
}
