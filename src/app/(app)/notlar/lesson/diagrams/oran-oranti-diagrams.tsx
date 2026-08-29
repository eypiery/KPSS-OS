import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-11 Oran ve Orantı için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — İçler-dışlar çarpımı: a/b=c/d ⇔ ad=bc. */
export function CrossMultiplicationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İçler-dışlar çarpımı">
      <text x="90" y="30" textAnchor="middle" className="fill-current text-base">a / b</text>
      <text x="150" y="30" textAnchor="middle" className="fill-current text-lg">=</text>
      <text x="200" y="30" textAnchor="middle" className="fill-current text-base">c / d</text>
      <g className={HOVER_HIGHLIGHT}>
        <path d="M 78 22 L 212 38" stroke={TEACH_PRIMARY} strokeWidth="1.5" fill="none" strokeDasharray="3 2" />
        <path d="M 102 22 L 188 38" stroke={TEACH_WARNING} strokeWidth="1.5" fill="none" strokeDasharray="3 2" />
      </g>
      <text x="130" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>a·d = b·c</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dışlar (a,d) ile içler (b,c) çarpımı eşitlenir — oran birimsizdir</text>
    </svg>
  );
}

/** 2 — Orantı sabiti tekniği: a/3=b/5=k → a=3k, b=5k. */
export function ProportionConstantDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Orantı sabiti tekniği">
      <text x="130" y="25" textAnchor="middle" className="fill-current text-sm">a/3 = b/5 = k</text>
      <text x="130" y="45" textAnchor="middle" className="fill-current text-lg">↓ her iki tarafı katıyla çarp</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>a = 3k</text>
        <text x="180" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>b = 5k</text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">k: ortak orantı sabiti (gerçek değer değil, çarpan)</text>
    </svg>
  );
}

/** 3 — Oran vs gerçek değer tuzağı: 2/7 oranı sayılar değildir. */
export function RatioVsRealValueTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Oran ile gerçek değer farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Oran 2/7&quot; ≠ sayılar 2 ve 7
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">2/7 yalnızca ORANDIR, gerçek değer değildir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          gerçek değerler: 2k ve 7k
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">k bilinmeden kesin sayı söylenemez</text>
    </svg>
  );
}

/** 4 — Orantı sabitiyle çözülmüş problem: a/3=b/5, a+b=24. */
export function ProportionConstantSolvedDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Orantı sabitiyle problem çözümü">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">a/3 = b/5, a+b=24</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>a=3k, b=5k → 3k+5k=24</text>
      </g>
      <text x="130" y="62" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>8k = 24 → k = 3</text>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          a = 3·3 = 9, b = 5·3 = 15
        </text>
      </g>
    </svg>
  );
}

/** 5 — Toplama özelliği: a/b=c/d=k → (a+c)/(b+d)=k. */
export function AdditionPropertyDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Orantının toplama özelliği">
      <text x="130" y="22" textAnchor="middle" className="fill-current text-sm">a/b = c/d = k</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="fill-current text-lg">↓ paylar ve paydalar kendi aralarında toplanır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (a+c) / (b+d) = k
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çapraz toplama (a+d)/(b+c) DEĞİLDİR</text>
    </svg>
  );
}

/** 6 — Doğru orantı vs ters orantı: bölüm sabit vs çarpım sabit. */
export function DirectInverseDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Doğru orantı ve ters orantı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Doğru orantı: y = k·x
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bölüm (y/x) sabit — biri artınca öbürü de artar</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Ters orantı: x · y = k
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çarpım sabit — biri artınca öbürü azalır</text>
    </svg>
  );
}

/** 7 — İşçi-gün problemi: ters orantı örneği. */
export function WorkerDaysDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İşçi-gün ters orantı problemi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="30" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>4 işçi · 6 gün</text>
        <text x="130" y="30" textAnchor="middle" className="fill-current text-lg">=</text>
        <text x="200" y="30" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>8 işçi · x gün</text>
      </g>
      <text x="130" y="52" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">işçi×gün = toplam iş (sabit): 4·6 = 8·x</text>
      <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>x = 24/8 = 3 gün</text>
    </svg>
  );
}

/** 8 — Karma orantı: doğru orantılı paya, ters orantılı paydaya. */
export function MixedProportionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Karma orantı yerleşimi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          a·c/b = sabit
        </text>
      </g>
      <text x="80" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>b: doğru orantılı → PAYA</text>
      <text x="80" y="60" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>c: ters orantılı → PAYDAYA</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>
          ters yazmak (a·b/c) sonucu TERSİNE çevirir
        </text>
      </g>
    </svg>
  );
}

/** 9 — Ters orantılı paylaşım: önce tersleri alınır, sonra doğru orantı gibi paylaşılır. */
export function InverseShareDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Ters orantılı paylaşım">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">1/2, 1/3, 1/5 ile TERS orantılı</text>
      <text x="130" y="40" textAnchor="middle" className="fill-current text-lg">↓ önce tersleri alınır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          2, 3, 5 ile DOĞRU orantılı
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">artık normal doğru orantı gibi paylaştırılır</text>
      <text x="130" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>çift ters alma tuzağına dikkat</text>
    </svg>
  );
}
