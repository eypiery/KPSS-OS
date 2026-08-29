import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-04 EBOB-EKOK için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — EBOB (ortak bölenlerin en büyüğü) ve EKOK (ortak katların en küçüğü) tanımı. */
export function EbobEkokDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="EBOB ve EKOK tanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="20" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>EBOB</text>
        <text x="65" y="45" textAnchor="middle" className="fill-current text-xs">12 ve 18&apos;i BÖLEN</text>
        <text x="65" y="63" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>en büyük sayı: 6</text>
      </g>
      <line x1="130" y1="10" x2="130" y2="110" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="20" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>EKOK</text>
        <text x="195" y="45" textAnchor="middle" className="fill-current text-xs">12 ve 18&apos;in KATI</text>
        <text x="195" y="63" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>en küçük sayı: 36</text>
      </g>
      <text x="130" y="100" textAnchor="middle" className="fill-current text-xs text-muted-foreground">Bölen küçülür (EBOB) · Kat büyür (EKOK)</text>
    </svg>
  );
}

/** 2 — Asal çarpan yöntemi: 12=2²·3, 18=2·3² → EBOB küçük üs, EKOK büyük üs. */
export function PrimeFactorMethodDiagram() {
  return (
    <svg viewBox="0 0 260 140" className="h-auto w-full max-w-sm text-foreground" aria-label="Asal çarpan yöntemi">
      <text x="10" y="18" className="fill-current text-sm">12 = 2² × 3</text>
      <text x="10" y="38" className="fill-current text-sm">18 = 2 × 3²</text>
      <line x1="10" y1="48" x2="250" y2="48" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="70" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>
          EBOB = 2¹ × 3¹ = 6
        </text>
      </g>
      <text x="10" y="88" className="fill-current text-xs text-muted-foreground">(ortak asallar, KÜÇÜK üsler)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="10" y="112" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          EKOK = 2² × 3² = 36
        </text>
      </g>
      <text x="10" y="130" className="fill-current text-xs text-muted-foreground">(tüm asallar, BÜYÜK üsler)</text>
    </svg>
  );
}

/** 3 — EBOB × EKOK = sayıların çarpımı (yalnız iki sayı için). */
export function ProductRelationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="EBOB-EKOK çarpım ilişkisi">
      <text x="60" y="25" textAnchor="middle" className="fill-current text-sm">12 × 18 = 216</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="180" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          6 × 36 = 216
        </text>
      </g>
      <text x="120" y="55" textAnchor="middle" className="fill-current text-lg" style={{ fill: TEACH_SUCCESS }}>=</text>
      <text x="130" y="80" textAnchor="middle" className="text-xs font-medium">EBOB × EKOK = sayıların çarpımı</text>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">(yalnız İKİ sayı için geçerli)</text>
    </svg>
  );
}

/** 4 — Sınır ilişkisi: EBOB ≤ küçük sayı ≤ büyük sayı ≤ EKOK. */
export function BoundDiagram() {
  return (
    <svg viewBox="0 0 300 80" className="h-auto w-full max-w-md text-foreground" aria-label="EBOB-EKOK sınır ilişkisi">
      <line x1="10" y1="40" x2="290" y2="40" stroke="currentColor" strokeWidth="1.5" />
      {[
        { x: 40, label: "EBOB=6", color: TEACH_PRIMARY },
        { x: 120, label: "12", color: "currentColor" },
        { x: 190, label: "18", color: "currentColor" },
        { x: 260, label: "EKOK=36", color: TEACH_WARNING },
      ].map((p) => (
        <g key={p.label} className={HOVER_HIGHLIGHT}>
          <circle cx={p.x} cy="40" r="5" fill={p.color} />
          <text x={p.x} y="60" textAnchor="middle" className="text-xs font-medium" style={{ fill: p.color }}>{p.label}</text>
        </g>
      ))}
      <text x="150" y="18" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">
        EBOB en solda (en küçük), EKOK en sağda (en büyük)
      </text>
    </svg>
  );
}

/** 5 — Problem sinyali: parçalama/paketleme (EBOB) vs buluşma/çakışma (EKOK). */
export function ProblemSignalDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="EBOB-EKOK problem sinyalleri">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="15" y="20" width="90" height="60" rx="6" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <text x="60" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>EBOB</text>
        <text x="60" y="62" textAnchor="middle" className="fill-current text-[10px]">parçala, paketle,</text>
        <text x="60" y="74" textAnchor="middle" className="fill-current text-[10px]">hiç artmasın</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="155" y="20" width="90" height="60" rx="6" fill="none" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="200" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>EKOK</text>
        <text x="200" y="62" textAnchor="middle" className="fill-current text-[10px]">birlikte tekrar,</text>
        <text x="200" y="74" textAnchor="middle" className="fill-current text-[10px]">yeniden çakışma</text>
      </g>
      <text x="130" y="105" textAnchor="middle" className="fill-current text-xs text-muted-foreground">Soru fiiline bak: bölmek mi, buluşmak mı?</text>
    </svg>
  );
}

/** 6 — Kalanlı tip: hangi bölene bölünürse bölünsün k kalanı verir → EKOK·t + k. */
export function RemainderPatternDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="EKOK kalanlı örüntü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Sayı = EKOK × t + k
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-xs text-muted-foreground">Her bölende k kalanı verir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_DANGER }}>
          Her bölende k EKSİK kalıyorsa: EKOK × t − k
        </text>
      </g>
    </svg>
  );
}

/** 7 — Kesir kalıpları: EKOK(payda)/EBOB(pay) vs EBOB(pay)/EKOK(payda) — yön karşılaştırması. */
export function FractionPatternDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesir kalıpları">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>
          Tam sayı YAPAN en küçük kesir
        </text>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          EKOK(payda) / EBOB(pay)
        </text>
      </g>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
          Tam sayıyı BÖLEN en büyük kesir
        </text>
        <text x="130" y="100" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          EBOB(pay) / EKOK(payda)
        </text>
      </g>
      <text x="130" y="115" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İki formül TERS yönlüdür</text>
    </svg>
  );
}

/** 8 — EBOB'u verilen iki sayı: x=EBOB·m, y=EBOB·n (m,n aralarında asal). */
export function GivenEbobDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="EBOB'u verilen sayılar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="35" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>x = EBOB × m</text>
        <text x="190" y="35" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>y = EBOB × n</text>
      </g>
      <text x="130" y="60" textAnchor="middle" className="fill-current text-xs text-muted-foreground">
        m ve n aralarında asaldır (EBOB(m,n)=1)
      </text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="fill-current text-xs">Toplam/fark verilirse m+n üzerinden olası çiftler taranır</text>
    </svg>
  );
}
