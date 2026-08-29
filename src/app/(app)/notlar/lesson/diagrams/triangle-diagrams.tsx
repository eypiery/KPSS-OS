/**
 * MAT-20 Üçgenler için elle çizilmiş, ÖĞRETİCİ SVG şemalar (dekoratif değil —
 * her biri, yanındaki bölümün kuralını/nedenini görsel olarak ispatlar veya
 * somutlaştırır). `currentColor` + CSS değişkenleriyle tema-uyumlu; harici
 * görsel (PNG/JPEG) yok, tamamen kodla üretilir.
 *
 * Mikro-etkileşim (görev talimatı #5): yalnızca ÖĞRETİCİ (renkli) elemanlar
 * `HOVER_HIGHLIGHT` ile hafif bir parlama kazanır — düz siyah/`currentColor`
 * yapısal çizgiler (üçgenin kendisi) DOKUNULMAZ, çünkü amaç "öğretilen şeye"
 * dikkat çekmek, her şeyi canlandırmak değil. Tamamen CSS (`group-hover`/
 * `group-focus-within` + `transition`); yeni JS/state/bağımlılık yok.
 * `DiagramBlock` (section-blocks.tsx) sarmalayıcıya `group` sınıfını verir.
 */

import { HOVER_HIGHLIGHT, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

const ALPHA = TEACH_PRIMARY;
const BETA = TEACH_SUCCESS;
const GAMMA = TEACH_WARNING;

/** 0 — Üçgenin temel elemanları: köşe/kenar isimlendirmesi. */
export function TriangleBasicDiagram() {
  return (
    <svg viewBox="0 0 220 190" className="h-auto w-full max-w-xs text-foreground" aria-label="Temel üçgen elemanları">
      <polygon points="110,20 20,160 200,160" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="110" y="14" textAnchor="middle" className="fill-current text-sm font-medium">A</text>
      <text x="8" y="172" textAnchor="middle" className="fill-current text-sm font-medium">B</text>
      <text x="212" y="172" textAnchor="middle" className="fill-current text-sm font-medium">C</text>
      <text x="110" y="42" textAnchor="middle" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>α</text>
      <text x="42" y="150" textAnchor="middle" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>β</text>
      <text x="178" y="150" textAnchor="middle" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: GAMMA }}>γ</text>
      <text x="60" y="98" textAnchor="middle" className="fill-current text-xs text-muted-foreground">c</text>
      <text x="160" y="98" textAnchor="middle" className="fill-current text-xs text-muted-foreground">b</text>
      <text x="110" y="176" textAnchor="middle" className="fill-current text-xs text-muted-foreground">a</text>
    </svg>
  );
}

/** 1 — "Köşeleri kopar, yan yana diz": iç açılar toplamının 180° (düz çizgi) ispatı. */
export function AngleSumProofDiagram() {
  return (
    <svg viewBox="0 0 320 170" className="h-auto w-full max-w-md text-foreground" aria-label="İç açılar toplamı ispatı">
      <polygon points="70,20 20,140 130,140" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M 45 128 A 35 35 0 0 1 60 100" fill="none" stroke={ALPHA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <path d="M 40 140 A 22 22 0 0 1 55 126" fill="none" stroke={BETA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <path d="M 108 140 A 22 22 0 0 1 118 122" fill="none" stroke={GAMMA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <text x="65" y="55" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>α</text>
      <text x="35" y="132" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>β</text>
      <text x="100" y="132" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: GAMMA }}>γ</text>

      <text x="175" y="80" textAnchor="middle" className="fill-current text-lg">→</text>

      <line x1="210" y1="120" x2="310" y2="120" stroke="currentColor" strokeWidth="2" />
      <path d="M 210 120 A 20 20 0 0 1 230 105" fill="none" stroke={BETA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
      <path d="M 230 105 A 20 20 0 0 1 260 105" fill="none" stroke={ALPHA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
      <path d="M 260 105 A 20 20 0 0 1 280 120" fill="none" stroke={GAMMA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
      <text x="218" y="112" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>β</text>
      <text x="245" y="98" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>α</text>
      <text x="268" y="112" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: GAMMA }}>γ</text>
      <text x="260" y="145" textAnchor="middle" className="fill-current text-xs font-medium">
        = 180° (düz çizgi)
      </text>
    </svg>
  );
}

/** 2 — Dış açı = uzak iki iç açının toplamı (α ve β aynı renkte dış açıda birleşir). */
export function ExteriorAngleDiagram() {
  return (
    <svg viewBox="0 0 260 170" className="h-auto w-full max-w-sm text-foreground" aria-label="Dış açı kuralı">
      <polygon points="70,20 20,140 160,140" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="160" y1="140" x2="230" y2="140" stroke="currentColor" strokeWidth="2" />
      <path d="M 45 128 A 35 35 0 0 1 60 100" fill="none" stroke={ALPHA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <path d="M 145 130 A 22 22 0 0 1 158 118" fill="none" stroke={BETA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <path d="M 160 130 A 22 22 0 0 0 178 122" fill="none" stroke={ALPHA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
      <path d="M 178 122 A 22 22 0 0 0 190 138" fill="none" stroke={BETA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
      <text x="65" y="55" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>α</text>
      <text x="130" y="122" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>β</text>
      <text x="168" y="118" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>α</text>
      <text x="188" y="118" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>β</text>
      <text x="200" y="90" textAnchor="middle" className="fill-current text-xs font-medium">dış açı = α+β</text>
    </svg>
  );
}

/** 3 — Küçük açı ↔ kısa kenar, büyük açı ↔ uzun kenar (iki üçgen karşılaştırması). */
export function AngleSideComparisonDiagram() {
  return (
    <svg viewBox="0 0 300 150" className="h-auto w-full max-w-md text-foreground" aria-label="Açı-kenar karşılaştırması">
      <polygon points="40,110 10,130 70,130" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="40" textLength="72" lengthAdjust="spacingAndGlyphs" y="145" textAnchor="middle" className="fill-current text-xs">küçük açı → kısa kenar</text>
      <path d="M 20 122 A 10 10 0 0 1 28 112" fill="none" stroke={ALPHA} strokeWidth="2" className={HOVER_HIGHLIGHT} />

      <text x="150" y="80" textAnchor="middle" className="fill-current text-lg text-muted-foreground">vs</text>

      <polygon points="260,30 190,130 300,130" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="245" textLength="102" lengthAdjust="spacingAndGlyphs" y="145" textAnchor="middle" className="fill-current text-xs">büyük açı → uzun kenar</text>
      <path d="M 215 118 A 30 30 0 0 1 245 65" fill="none" stroke={GAMMA} strokeWidth="2.5" className={HOVER_HIGHLIGHT} />
    </svg>
  );
}

/** 4 — Üçgen eşitsizliği: çok kısa (açık kalır) / çok uzun (üst üste biner) / tam uyar. */
export function TriangleInequalityDiagram() {
  return (
    <svg viewBox="0 0 320 130" className="h-auto w-full max-w-md text-foreground" aria-label="Üçgen eşitsizliği">
      <line x1="10" y1="100" x2="60" y2="20" stroke="currentColor" strokeWidth="2" />
      <line x1="60" y1="20" x2="95" y2="100" stroke="currentColor" strokeWidth="2" />
      <line x1="10" y1="100" x2="80" y2="100" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      <text x="50" y="120" textAnchor="middle" className="fill-current text-[10px]">çok kısa: açık kalır</text>

      <line x1="120" y1="100" x2="170" y2="20" stroke="currentColor" strokeWidth="2" />
      <line x1="170" y1="20" x2="140" y2="100" stroke={GAMMA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <line x1="120" y1="100" x2="230" y2="100" stroke="currentColor" strokeWidth="2" />
      <text x="175" y="120" textAnchor="middle" className="fill-current text-[10px]">çok uzun: üst üste biner</text>

      <polygon points="280,20 250,100 310,100" fill="none" stroke={BETA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <text x="280" textLength="72" lengthAdjust="spacingAndGlyphs" y="120" textAnchor="middle" className="fill-current text-[10px]">tam uyar: üçgen oluşur</text>
    </svg>
  );
}

/** 5 — Kenarlarına göre sınıflandırma ikonları (küçük, kart başlığı yanında; hover yok — çok küçük/dekoratif değil). */
export function EquilateralIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="30,4 4,48 56,48" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function IsoscelesIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="30,4 10,48 50,48" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function ScaleneIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="14,4 4,48 56,48" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function AcuteIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="30,6 8,46 52,46" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function RightAngleIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="6,6 6,46 54,46" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M 6 38 L 14 38 L 14 46" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function ObtuseIcon() {
  return (
    <svg viewBox="0 0 60 52" className="h-10 w-12 text-foreground">
      <polygon points="10,20 4,46 56,46" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** 6 — Pisagor: her kenar üzerine kare çizilmiş klasik alan ispatı. */
export function PythagoreanSquaresDiagram() {
  return (
    <svg viewBox="0 0 220 190" className="h-auto w-full max-w-xs text-foreground" aria-label="Pisagor teoremi kare ispatı">
      <polygon points="60,150 60,70 160,150" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M 60 138 L 72 138 L 72 150" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {/* a² — dik kenar (dikey) üzerindeki kare */}
      <rect x="20" y="70" width="40" height="80" fill="none" stroke={ALPHA} strokeWidth="1.5" strokeDasharray="3 2" className={HOVER_HIGHLIGHT} />
      <text x="40" y="115" textAnchor="middle" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>a²</text>
      {/* b² — dik kenar (yatay) üzerindeki kare */}
      <rect x="60" y="150" width="100" height="30" fill="none" stroke={BETA} strokeWidth="1.5" strokeDasharray="3 2" className={HOVER_HIGHLIGHT} />
      <text x="110" y="170" textAnchor="middle" className={`text-xs ${HOVER_HIGHLIGHT}`} style={{ fill: BETA }}>b²</text>
      {/* c² — hipotenüs üzerindeki kare (basitleştirilmiş, dışa doğru) */}
      <text x="130" y="100" textAnchor="middle" className={`text-xs font-medium ${HOVER_HIGHLIGHT}`} style={{ fill: GAMMA }}>c²</text>
      <text x="60" y="65" textAnchor="middle" className="fill-current text-xs text-muted-foreground">a</text>
      <text x="115" y="163" textAnchor="middle" className="fill-current text-xs text-muted-foreground">b</text>
      <text x="105" y="105" textAnchor="middle" className="fill-current text-xs text-muted-foreground">c</text>
    </svg>
  );
}

export function RightTriangle306090Diagram() {
  return (
    <svg viewBox="0 0 200 150" className="h-auto w-full max-w-xs text-foreground" aria-label="30-60-90 üçgeni">
      <polygon points="20,130 20,20 170,130" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M 20 118 L 32 118 L 32 130" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text x="4" y="78" textAnchor="middle" className="fill-current text-xs">x</text>
      <text x="100" y="12" textAnchor="middle" className="fill-current text-xs">60°</text>
      <text x="150" y="126" textAnchor="middle" className="fill-current text-xs">30°</text>
      <text x="100" y="146" textAnchor="middle" className="fill-current text-xs text-muted-foreground">x√3</text>
      <text x="105" y="70" textAnchor="middle" className="fill-current text-xs text-muted-foreground">2x</text>
    </svg>
  );
}

export function RightTriangle454590Diagram() {
  return (
    <svg viewBox="0 0 200 150" className="h-auto w-full max-w-xs text-foreground" aria-label="45-45-90 üçgeni">
      <polygon points="20,130 20,20 170,130" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M 20 118 L 32 118 L 32 130" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text x="4" y="78" textAnchor="middle" className="fill-current text-xs">x</text>
      <text x="40" y="34" textAnchor="middle" className="fill-current text-xs">45°</text>
      <text x="150" y="126" textAnchor="middle" className="fill-current text-xs">45°</text>
      <text x="100" y="146" textAnchor="middle" className="fill-current text-xs text-muted-foreground">x</text>
      <text x="105" y="70" textAnchor="middle" className="fill-current text-xs text-muted-foreground">x√2</text>
    </svg>
  );
}

/** İki özel dik üçgeni yan yana gösterir (30-60-90 ve 45-45-90 birlikte öğretilir). */
export function SpecialTrianglesDiagram() {
  return (
    <div className="flex flex-wrap items-start justify-center gap-6">
      <RightTriangle306090Diagram />
      <RightTriangle454590Diagram />
    </div>
  );
}

/** 7 — Dikdörtgenin köşegenle iki eşit üçgene bölünmesi: alan formülünün "neden"i. */
export function AreaHalfRectangleDiagram() {
  return (
    <svg viewBox="0 0 220 140" className="h-auto w-full max-w-xs text-foreground" aria-label="Üçgen alanı = dikdörtgenin yarısı">
      <rect x="20" y="20" width="180" height="100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" />
      <polygon
        points="20,120 200,120 200,20"
        fill="var(--color-primary)"
        fillOpacity="0.12"
        stroke={ALPHA}
        strokeWidth="2"
        className={HOVER_HIGHLIGHT}
      />
      <line x1="20" y1="20" x2="200" y2="120" stroke="currentColor" strokeWidth="1.5" />
      <text x="110" y="135" textAnchor="middle" className="fill-current text-xs text-muted-foreground">taban</text>
      <text x="35" y="72" textAnchor="middle" className="fill-current text-xs text-muted-foreground">yükseklik</text>
      <text x="150" y="90" textAnchor="middle" className={`text-xs font-medium ${HOVER_HIGHLIGHT}`} style={{ fill: ALPHA }}>yarısı</text>
    </svg>
  );
}

/** 8 — Benzerlikte kenar k, alan k² oranlı: küçük ve k-katı büyütülmüş üçgen. */
export function SimilarityAreaScalingDiagram() {
  return (
    <svg viewBox="0 0 260 150" className="h-auto w-full max-w-md text-foreground" aria-label="Benzerlikte alan oranı">
      <polygon points="40,110 20,130 60,130" fill="none" stroke={ALPHA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <text x="40" textLength="72" lengthAdjust="spacingAndGlyphs" y="145" textAnchor="middle" className="fill-current text-[10px]">taban=b, yükseklik=h, Alan=A</text>

      <text x="130" y="80" textAnchor="middle" className="fill-current text-lg text-muted-foreground">→ k kat →</text>

      <polygon points="220,20 180,130 260,130" fill="none" stroke={GAMMA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <text x="220" textLength="72" lengthAdjust="spacingAndGlyphs" y="145" textAnchor="middle" className="fill-current text-[10px]">taban=kb, yükseklik=kh, Alan=k²A</text>
    </svg>
  );
}

/** 9 — Kenarortay ve ağırlık merkezinde 2:1 oranı. */
export function MedianDiagram() {
  return (
    <svg viewBox="0 0 220 170" className="h-auto w-full max-w-xs text-foreground" aria-label="Kenarortay ve ağırlık merkezi">
      <polygon points="110,20 20,150 200,150" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="110" y1="20" x2="110" y2="150" stroke={ALPHA} strokeWidth="2" className={HOVER_HIGHLIGHT} />
      <circle cx="110" cy="107" r="4" fill={GAMMA} className={HOVER_HIGHLIGHT} />
      <text x="122" y="111" className={`text-xs font-medium ${HOVER_HIGHLIGHT}`} style={{ fill: GAMMA }}>G</text>
      <text x="112" y="60" className="text-xs text-muted-foreground fill-current">2 birim</text>
      <text x="112" y="135" className="text-xs text-muted-foreground fill-current">1 birim</text>
      <text x="110" y="164" textAnchor="middle" className="fill-current text-xs">M (orta nokta)</text>
    </svg>
  );
}
