import { HOVER_HIGHLIGHT, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-15 Permütasyon, Kombinasyon ve Olasılık için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Sayma ilkeleri: toplama (ya/veya) vs çarpma (ve/sonra). */
export function CountingPrincipleDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Toplama ve çarpma ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;ya A ya B&quot; → TOPLA (a+b)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ayrık seçenekler, tek iş bir yoldan yapılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;önce A sonra B&quot; → ÇARP (a×b)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ardışık adımlar, her adım bir öncekinden bağımsız seçilir</text>
    </svg>
  );
}

/** 2 — Permütasyon temeli: n! ve P(n,r). */
export function PermutationBasicDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Permütasyon temeli">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">3 kişi 3 koltuğa kaç şekilde oturur?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>3 × 2 × 1 = 3!</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="60" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her koltuk bir öncekinden bir azalan seçenekle doldurulur</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="83" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          r&apos;li seçimde: P(n,r) = n!/(n−r)!
        </text>
      </g>
    </svg>
  );
}

/** 3 — Dairesel vs düz permütasyon: bir kişi sabitlenir. */
export function CircularVsLinearDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dairesel ve düz permütasyon farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Düz sırada: n! (her dizilim farklı)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">A-B-C ile B-C-A farklı dizilimlerdir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Yuvarlak masada: (n−1)!
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bir kişi sabitlenir — dönüşle aynı olan dizilimler tekrar sayılmaz</text>
    </svg>
  );
}

/** 4 — Tekrarlı permütasyon: aynı harflerin faktöriyeline bölünür. */
export function RepeatedPermutationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tekrarlı permütasyon">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">&quot;ANNE&quot; kelimesinin dizilişleri</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="40" textAnchor="middle" className="fill-current text-lg">↓ 2 tane &quot;N&quot; birbirinden ayırt edilemez</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          4! / 2! = 12
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tekrar eden harflerin faktöriyeline BÖLÜNÜR, yoksa fazla sayılır</text>
    </svg>
  );
}

/** 5 — Kombinasyon ve permütasyon-kombinasyon ilişkisi. */
export function CombinationRelationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kombinasyon ve permütasyon ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          C(n,r) = n! / (r!(n−r)!)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sıra ÖNEMSİZ — yalnızca seçim sayılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          P(n,r) = C(n,r) × r!
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">permütasyon = seçim × sıralama</text>
    </svg>
  );
}

/** 6 — Permütasyon vs kombinasyon kararı: sinyaller. */
export function PermCombDecisionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Permütasyon-kombinasyon karar sinyalleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;Başkan-yardımcı&quot; → SIRALI → Permütasyon
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kim başkan kim yardımcı önemli, roller farklı</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;İki üyeli komisyon&quot; → SIRASIZ → Kombinasyon
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kim önce seçildi önemsiz, hepsi aynı role sahip</text>
    </svg>
  );
}

/** 7 — Olasılık tanımı: istenen/tüm, 0≤P≤1. */
export function ProbabilityDefinitionDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Olasılık tanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          P(E) = istenen durum / tüm durum
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1 zar → 6 durum; çift gelme: 3/6=1/2</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          0 (imkânsız) ≤ P(E) ≤ 1 (kesin)
        </text>
      </g>
    </svg>
  );
}

/** 8 — Ayrık vs bağımsız olaylar: topla vs çarp. */
export function DisjointIndependentDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Ayrık ve bağımsız olaylar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Ayrık (bağdaşmaz): P(A∪B)=P(A)+P(B)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikisi AYNI ANDA gerçekleşemez</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Bağımsız: P(A∩B)=P(A)×P(B)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">biri diğerini ETKİLEMEZ, ikisi birlikte olabilir</text>
    </svg>
  );
}

/** 9 — Tümleyen ile "en az bir" tekniği. */
export function ComplementAtLeastOneDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tümleyen ve en az bir tekniği">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">&quot;En az bir tura gelme&quot; olasılığı</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="40" textAnchor="middle" className="fill-current text-lg">↓ hiç tura gelmeme daha kolay hesaplanır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          P(en az bir) = 1 − P(hiçbiri)
        </text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğrudan saymak yerine tümleyenden gidilir</text>
    </svg>
  );
}

/** 10 — İadeli vs iadesiz çekim: payda sabit mi azalır mı. */
export function WithWithoutReplacementDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İadeli ve iadesiz çekim farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          İadeli: her çekimde toplam SABİT
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çekilen tekrar torbaya konur</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          İadesiz: her çekimde toplam 1 AZALIR
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikinci çekimin paydası ilkinden 1 eksiktir</text>
    </svg>
  );
}
