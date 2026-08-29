import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-13 Problemler için elle çizilmiş, öğretici SVG şemalar (10 alt tip + ortak şablon). */

/** 1 — Ortak problem şablonu: bilinmeyeni seç → çevir → çöz → istenene dön. */
export function ProblemTemplateDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Ortak problem çözüm şablonu">
      <g className={HOVER_HIGHLIGHT}>
        {["Bilinmeyeni seç", "Denkleme çevir", "Çöz", "İstenene dön"].map((t, i) => (
          <text key={t} x={35 + i * 70} textLength="62" lengthAdjust="spacingAndGlyphs" y="30" textAnchor="middle" className="text-[11px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="260" y2="42" stroke="currentColor" strokeWidth="1" />
      {[70, 140, 210].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="140" y="70" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tüm 10 alt tip bu dört adımın üzerine kendi kuralını ekler</text>
      <text x="140" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>son adım: istenen çoğu kez x&apos;in kendisi DEĞİLDİR</text>
    </svg>
  );
}

/** 2 — Sayı problemleri: ardışık sayılarda ortanca seçimi işlemi kısaltır. */
export function ConsecutiveNumberDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Ardışık sayılarda ortanca seçimi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="60" y="30" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>n−1</text>
        <text x="130" y="30" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>n</text>
        <text x="200" y="30" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>n+1</text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üç ardışık sayı toplamı = (n−1)+n+(n+1)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="75" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>= 3n (ortanca×adet)</text>
      </g>
    </svg>
  );
}

/** 3 — Kesir problemleri: "kalanının" ifadesi kalana uygulanır. */
export function RemainderFractionDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Kesir problemlerinde kalanının uygulaması">
      <text x="140" y="20" textAnchor="middle" className="fill-current text-sm">bütün: x</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>harcanan: x/3</text>
        <text x="210" y="45" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>kalan: 2x/3</text>
      </g>
      <text x="140" y="65" textAnchor="middle" className="fill-current text-lg">↓ kalanının yarısı</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (2x/3)·(1/2) = x/3
        </text>
      </g>
    </svg>
  );
}

/** 4 — Yaş problemleri: fark sabit, oran değişken. */
export function AgeDifferenceDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yaş probleminde fark ve oran">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">Bugün: baba 40, oğul 10 (fark 30)</text>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-lg">↓ 10 yıl sonra</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          baba 50, oğul 20 (fark YİNE 30)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">oran 4→2,5 değişti ama FARK hiç değişmedi</text>
      <text x="130" y="96" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>t yıl sonra herkese aynı t eklenir</text>
    </svg>
  );
}

/** 5 — Yüzde: ardışık yüzdeler çarpılır, toplanmaz. */
export function ConsecutivePercentTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ardışık yüzde tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          %10 + %10 zam = 1,1 × 1,1 = 1,21 → %21
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her zam kendinden ÖNCEKİ yeni değere uygulanır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          %10+%10 = %20 YANLIŞ
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüzdeler toplanmaz, çarpanlar (1,1) çarpılır</text>
    </svg>
  );
}

/** 6 — Kâr-zarar: satış = maliyet(1±yüzde/100), maliyet tabanı. */
export function ProfitLossChainDiagram() {
  return (
    <svg viewBox="0 0 280 95" className="h-auto w-full max-w-md text-foreground" aria-label="Kâr-zarar zinciri">
      <g className={HOVER_HIGHLIGHT}>
        {["Alış (Maliyet)", "→ %kâr ekle", "Satış Fiyatı"].map((t, i) => (
          <text key={t} x={45 + i * 95} y="30" textAnchor="middle" className="text-[11px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <text x="140" y="55" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>Satış = Maliyet · (1 + kâr%/100)</text>
      <text x="140" y="78" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">aksi belirtilmedikçe yüzde MALİYET üzerinden hesaplanır</text>
    </svg>
  );
}

/** 7 — Faiz: F=A·n·t/100 (yıl) veya /1200 (ay). */
export function SimpleInterestDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Basit faiz formülü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="28" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          F = A·n·t / 100
        </text>
      </g>
      <text x="130" y="45" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">A: anapara, n: yıllık faiz oranı %, t: yıl</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          süre AY ise: F = A·n·t / 1200
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">100/1200 karışırsa sonuç 12 kat şaşar</text>
    </svg>
  );
}

/** 8 — Karışım: madde/toplam tablosu, su eklemek maddeyi değiştirmez. */
export function MixtureTableDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Karışım madde-toplam tablosu">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">%20 tuzlu 100g su + su eklenir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>tuz: 20g (DEĞİŞMEZ)</text>
        <text x="130" y="60" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>toplam: 100g → 150g (ARTAR)</text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>yeni oran = 20/150 (düştü)</text>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">oran daima madde/toplam</text>
    </svg>
  );
}

/** 9 — Hareket: ortalama hız = toplam yol/toplam zaman, hızların ortalaması DEĞİL. */
export function AverageSpeedTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Ortalama hız tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">Gidiş 60 km/s, dönüş 40 km/s</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          (60+40)/2 = 50 YANLIŞ
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hızların ortalaması süreleri göz ardı eder</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ortalama hız = toplam yol / toplam zaman
        </text>
      </g>
      <text x="130" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">(48 km/s — 50 değil)</text>
    </svg>
  );
}

/** 10 — İşçi-havuz: 1/a+1/b=1/T, boşaltan negatif katılır. */
export function WorkerPoolDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İşçi-havuz birim iş toplamı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          1/a + 1/b = 1/T
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">birlikte çalışanların birim işleri TOPLANIR</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          boşaltan musluk: 1/a − 1/b
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">boşaltan daima EKSİ katılır</text>
    </svg>
  );
}

/** 11 — Ortalama: toplam=ortalama×adet, yeni eleman etkisini toplam üzerinden hesapla. */
export function AverageTotalDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ortalama-toplam ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          toplam = ortalama × adet
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ortalama sorularında TOPLAMLARLA çalışılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ortalaması o olan gruba o değeri eklenirse: ortalama DEĞİŞMEZ
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">eklenen eleman ortalamadan farklıysa ortalama kayar</text>
    </svg>
  );
}
