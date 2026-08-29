import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-17 Tablo ve Grafik Yorumlama için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Grafik türleri ve amaçları: tablo, çubuk, çizgi, daire. */
export function GraphTypesDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Grafik türleri ve amaçları">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>Tablo</text>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>Çubuk</text>
      </g>
      <text x="65" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesin değer, çapraz okuma</text>
      <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kategori karşılaştırma</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="75" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>Çizgi</text>
        <text x="195" y="75" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>Daire</text>
      </g>
      <text x="65" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">zamanla değişim/trend</text>
      <text x="195" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">parça-bütün oranı</text>
      <text x="130" y="105" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">soru hangi biçimi okumak istediğini belirler</text>
    </svg>
  );
}

/** 2 — Daire grafik köprüsü: 360°=%100, %1=3,6°. */
export function PieChartBridgeDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Daire grafik yüzde-derece köprüsü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          360° = %100 → %1 = 3,6°
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tüm daire tek bir referans birimidir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          dilim açısı = yüzde × 3,6
        </text>
      </g>
    </svg>
  );
}

/** 3 — Yüzde vs derece tuzağı: %25=25° yanlış, doğrusu 90°. */
export function PercentDegreeTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Yüzde ve derece karıştırma tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          %25 = 25° YANLIŞ
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüzde ile dereceyi doğrudan eşitlemek hata</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          %25 = 25×3,6 = 90° DOĞRU
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çeyrek daire (90°) tam olarak %25&apos;tir</text>
    </svg>
  );
}

/** 4 — Dilim değeri hesabı: açı/yüzdeden gerçek değere iki adım. */
export function SliceValueDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dilim değeri hesabı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">merkez açısı 90°, toplam 800 kişi</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>1. adım: yüzde = 90/3,6 = %25</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>2. adım: değer = 800×0,25</text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>= 200 kişi</text>
    </svg>
  );
}

/** 5 — Artış oranı formülü: (yeni-eski)/eski×100. */
export function GrowthRateFormulaDiagram() {
  return (
    <svg viewBox="0 0 260 85" className="h-auto w-full max-w-sm text-foreground" aria-label="Artış oranı formülü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          artış oranı = (yeni−eski)/eski × 100
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">değişim miktarı, BAŞLANGIÇ değerine oranlanır</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="75" textAnchor="middle" className="fill-current text-xs">örn: 200&apos;den 250&apos;ye çıkış: (250−200)/200×100=%25</text>
    </svg>
  );
}

/** 6 — Artış oranının tabanı: eski değere bölünür, yeniye değil. */
export function GrowthRateBaseTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Artış oranı tabanı tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          (250−200)/200 = %25 DOĞRU
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ESKİ (başlangıç) değere bölünür</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          (250−200)/250 = %20 YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yeni değere bölmek farklı (yanlış) bir oran verir</text>
    </svg>
  );
}

/** 7 — Yüzde puan vs yüzde artış: %20'den %25'e çıkış. */
export function PercentagePointVsGrowthDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yüzde puan ve yüzde artış farkı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">bir oran %20&apos;den %25&apos;e çıkıyor</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>yüzde PUAN farkı: 25−20 = 5 puan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>yüzde ARTIŞ: (25−20)/20×100</text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>= %25 artış (5 puan DEĞİL)</text>
    </svg>
  );
}

/** 8 — Tablo okuma: toplam satır/sütunla eksik değeri tamamlama. */
export function TableReadingDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Tablo okuma ve eksik değer bulma">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">A: 30, B: 45, Toplam: 100</text>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-lg">↓ C = Toplam − (A+B)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          C = 100 − (30+45)
        </text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>C = 25</text>
    </svg>
  );
}

/** 9 — Eksen ölçeği tuzağı: kesikli eksen ve eğim vs değer. */
export function AxisScaleTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Eksen ölçeği ve kesikli eksen tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Kesikli/sıfırdan başlamayan eksen
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çubukların GÖRSEL oranı gerçek oranı yansıtmaz</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Dik eğim = hızlı DEĞİŞİM, büyük değer DEĞİL
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">değer daima eksen ölçeğinden okunmalıdır</text>
    </svg>
  );
}
