import { HOVER_HIGHLIGHT, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-24 Katı Cisimler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Genel hacim mantığı: prizma/silindir taban×h vs piramit/koni 1/3'ü. */
export function GeneralVolumeLogicDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel hacim mantığı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Prizma / Silindir: Hacim = taban alanı × h
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">taban aynı yükseklik boyunca uzanır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Piramit / Koni: Hacim = taban alanı × h / 3
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">aynı taban/yükseklikteki prizma/silindirin 1/3&apos;ü</text>
    </svg>
  );
}

/** 2 — Dikdörtgenler prizması ve küp: hacim, yüzey, köşegen. */
export function RectangularPrismCubeDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Dikdörtgenler prizması ve küp formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>Prizma (a,b,c): Hacim=abc, Yüzey=2(ab+bc+ac)</text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">köşegen=√(a²+b²+c²)</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>Küp (kenar a): Hacim=a³, Yüzey=6a²</text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">köşegen=a√3 (küp, prizmanın a=b=c özel hâlidir)</text>
    </svg>
  );
}

/** 3 — Küp köşegeni vs kare köşegeni: üç boyut vs iki boyut. */
export function CubeDiagonalTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Küp ve kare köşegeni farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kare köşegeni (2 boyutlu) = a√2
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">düz bir yüzey üzerindeki köşegen</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Küp köşegeni (3 boyutlu) = a√3
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">cismin içinden geçen, uzayda üç boyutlu köşegen</text>
    </svg>
  );
}

/** 4 — Silindir: hacim, yanal alan, toplam yüzey. */
export function CylinderDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Silindir formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hacim = πr²h
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">taban alanı (πr²) × yükseklik</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          Yanal alan=2πrh; Toplam yüzey=2πrh+2πr²
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">toplam yüzey = yanal + iki taban dairesi</text>
    </svg>
  );
}

/** 5 — Koni: hacim, ana doğru, yanal alan. */
export function ConeDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Koni formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hacim = πr²h/3
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">aynı taban/yükseklikteki silindirin 1/3&apos;ü</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="75" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_WARNING }}>
          ana doğru l=√(r²+h²); yanal alan=πrl
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">l, r ve h&apos;nin oluşturduğu dik üçgenin hipotenüsüdür</text>
    </svg>
  );
}

/** 6 — Koni yüksekliği vs ana doğrusu: h hacimde, l yanal alanda. */
export function ConeHeightVsSlantTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Koni yükseklik ve ana doğru karışıklığı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hacimde: YÜKSEKLİK (h) kullanılır
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">πr²h/3 — tabana dik uzaklık</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Yanal alanda: ANA DOĞRU (l) kullanılır
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">πrl — tepe noktasından taban çemberine eğik uzaklık</text>
    </svg>
  );
}

/** 7 — Küre: hacim ve yüzey alanı. */
export function SphereDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Küre formülleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hacim = 4πr³/3
        </text>
      </g>
      <line x1="20" y1="45" x2="240" y2="45" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_WARNING }}>
          Yüzey alanı = 4πr²
        </text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hacim r&apos;nin küpü, alan r&apos;nin karesiyle ölçeklenir</text>
    </svg>
  );
}

/** 8 — Küre hacmi vs yüzey alanı: üs karışıklığı (r³ vs r²). */
export function SphereVolumeAreaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Küre hacmi ve alanı üs farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hacim: 4πr³/3 (r&apos;NİN KÜPÜ)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">3 boyutlu dolgu, katsayı 4/3</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Yüzey alanı: 4πr² (r&apos;NİN KARESİ)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">2 boyutlu kaplama, katsayı 4</text>
    </svg>
  );
}

/** 9 — Ölçekleme: yarıçap 2 katına çıkarsa hacim 8, alan 4 kat artar. */
export function ScalingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yarıçap büyüdükçe hacim ve alan artışı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">yarıçap r → 2r (2 katına çıkarsa)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          hacim: (2r)³/r³ = 8 KAT artar
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          yüzey alanı: (2r)²/r² = 4 KAT artar
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üs farkı (küp vs kare), oransal artış sorularının anahtarıdır</text>
    </svg>
  );
}
