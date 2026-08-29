import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-26 Sayısal Mantık için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Sayısal mantığın doğası: formül değil, sistematik yöntem. */
export function NatureOfLogicDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sayısal mantığın doğası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Ezberlenecek bir FORMÜL YOK
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">diğer matematik konularından farklıdır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          YÖNTEM var: düzenli gösterim + sistematik eleme
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yorum gücünü ölçer, ağırlığı artan bir soru grubu</text>
    </svg>
  );
}

/** 2 — Evrensel çözüm stratejisi: 4 adım. */
export function UniversalStrategyDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Evrensel çözüm stratejisi">
      <g className={HOVER_HIGHLIGHT}>
        {["1. Düzenli göster", "2. Kesin bilgiden başla", "3. Eleme yap", "4. Kalan = cevap"].map((t, i) => (
          <text key={t} x={35 + i * 70} textLength="62" lengthAdjust="spacingAndGlyphs" y="30" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="260" y2="42" stroke="currentColor" strokeWidth="1" />
      {[70, 140, 210].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="140" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>tüm soru tiplerinde aynı iskelet</text>
      <text x="140" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tablo/liste + koşulları tek tek uygula + çelişeni at</text>
    </svg>
  );
}

/** 3 — Örüntü kuralı arama sırası: fark → çarpım → karma → basamak. */
export function PatternRuleOrderDiagram() {
  return (
    <svg viewBox="0 0 280 90" className="h-auto w-full max-w-md text-foreground" aria-label="Örüntü kuralı arama sırası">
      <g className={HOVER_HIGHLIGHT}>
        {["1. Fark", "2. Çarpım/Oran", "3. Karma", "4. Basamak"].map((t, i) => (
          <text key={t} x={35 + i * 70} y="30" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="260" y2="42" stroke="currentColor" strokeWidth="1" />
      {[70, 140, 210].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="140" textLength="272" lengthAdjust="spacingAndGlyphs" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>en basit kuraldan en karmaşığa doğru denenir</text>
      <text x="140" y="82" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">MAT-16&apos;daki sıralı+geometrik kuralın serbest hâli</text>
    </svg>
  );
}

/** 4 — Tek kural varsayımı tuzağı: birden fazla terimle doğrulama gerekir. */
export function SingleRuleTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tek kural varsayımı tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">2, 4, 8, ... sonraki terim?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;×2 kuralı kesin, cevap 16&quot; YETERSİZ
        </text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnız 3 terimle kural KESİNLEŞTİRİLEMEZ</text>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="88" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          en az 4. terimle kural doğrulanmalı
        </text>
      </g>
    </svg>
  );
}

/** 5 — Rakam/işlem bulmacası: basamak kısıtından eksik rakamı bulma. */
export function DigitPuzzleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Rakam bulmacası örneği">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">A7 + 5B = 132 (A,B rakam)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="45" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>birler basamağı: 7+B, 2 ile bitmeli</text>
      </g>
      <text x="130" y="62" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">7+B=12 (elde 1) → B=5</text>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="92" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>onlar basamağı: A+5+1(elde)=13 → A=7</text>
      </g>
    </svg>
  );
}

/** 6 — Mantıksal sıralama ve eşleştirme: tablo + eleme. */
export function OrderingMatchingDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralama ve eşleştirme tablo yöntemi">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">3 kişi, 3 renk — kim hangi rengi seçti?</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="40" y="28" width="180" height="55" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="100" y1="28" x2="100" y2="83" stroke={TEACH_PRIMARY} strokeWidth="1" />
        <line x1="160" y1="28" x2="160" y2="83" stroke={TEACH_PRIMARY} strokeWidth="1" />
        <line x1="40" y1="46" x2="220" y2="46" stroke={TEACH_PRIMARY} strokeWidth="1" />
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesin ipucundan başlanır, çelişen kutucuklar elenir</text>
    </svg>
  );
}

/** 7 — Sıralama yönü tuzağı: "önünde" vs "önce" karışıklığı. */
export function OrderingDirectionTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralama yönü karışıklığı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;A, B&apos;nin ÖNÜNDE&quot; → A, B&apos;den daha ileride/yukarıda
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sırada B&apos;den önce yer alır (örn. kuyrukta)</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;A, B&apos;den ÖNCE geldi&quot; → zamanda A daha erken
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ifade türü baştan sabitlenmeli, karıştırılmamalı</text>
    </svg>
  );
}

/** 8 — Terazi/denklik ve kurallı işlem: eşitlik olarak yazma. */
export function ScaleEquationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Terazi ve kurallı işlem">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">1 elma = 2 armut; 1 armut = 3 erik</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>1 elma = 2×3 = 6 erik</text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">birim seçilir (erik=1), zincirleme eşitlik kurulur</text>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          kurallı işlem: verilen sembol kuralı aynen uygulanır
        </text>
      </g>
    </svg>
  );
}

/** 9 — "Her zaman/asla" ifadelerinin tek karşı örnekle çürütülmesi. */
export function AlwaysNeverTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Her zaman ve asla ifadelerinin çürütülmesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;Her zaman doğrudur&quot; iddiası
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TEK bir karşı örnek bulmak yeterlidir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          bir karşı örnek → iddia ÇÜRÜR
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çoğu durumda doğru olması yetmez, İSTİSNASIZ olmalı</text>
    </svg>
  );
}

/** 10 — Zaman yönetimi: şıklardan geri giderek test etme. */
export function BacktrackStrategyDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Şıklardan geri giderek test etme">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">soru uzun sürüyor, doğrudan çözüm zor</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>her şıkkı sırayla koşullara SOK</text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çelişki çıkaran şık elenir</text>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>tüm koşulları sağlayan tek şık = cevap</text>
      </g>
    </svg>
  );
}
