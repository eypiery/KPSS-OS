import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-22 Çember ve Daire için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Çember vs daire: kenar (uzunluk) vs dolu bölge (alan). */
export function CircleVsDiskDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Çember ve daire farkı">
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="70" cy="50" r="35" fill="none" stroke={TEACH_PRIMARY} strokeWidth="2" />
        <text x="70" y="95" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>Çember (kenar)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="190" cy="50" r="35" fill={TEACH_WARNING} opacity="0.3" stroke={TEACH_WARNING} strokeWidth="2" />
        <text x="190" y="95" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>Daire (dolu bölge)</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="20" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çevre=2πr (çemberin uzunluğu); alan=πr² (dairenin yüzölçümü)</text>
    </svg>
  );
}

/** 2 — Çevre vs alan karışıklığı: boyut farkı (uzunluk vs alan). */
export function CircumferenceAreaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Çevre ve alan formülü farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Çevre = 2πr (UZUNLUK, r&apos;nin 1. kuvveti)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çemberin etrafını sarma uzunluğu</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Alan = πr² (ALAN, r&apos;nin 2. kuvveti)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki formülü karıştırmak boyut hatasına yol açar</text>
    </svg>
  );
}

/** 3 — Merkez açı: köşesi merkezde, gördüğü yaya eşit. */
export function CentralAngleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Merkez açı tanımı">
      <circle cx="130" cy="55" r="40" fill="none" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="130" y1="55" x2="165" y2="30" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="130" y1="55" x2="165" y2="80" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="150" y="58" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>α</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <path d="M 165 30 A 40 40 0 0 1 165 80" fill="none" stroke={TEACH_SUCCESS} strokeWidth="2.5" />
      </g>
      <text x="130" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>merkez açı α = gördüğü yayın ölçüsü</text>
    </svg>
  );
}

/** 4 — Çevre açı: köşesi çember üzerinde, gördüğü yayın yarısı. */
export function InscribedAngleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Çevre açı tanımı">
      <circle cx="130" cy="55" r="40" fill="none" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="100" y1="20" x2="165" y2="30" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <line x1="100" y1="20" x2="165" y2="80" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="108" y="30" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>β</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <path d="M 165 30 A 40 40 0 0 1 165 80" fill="none" stroke={TEACH_SUCCESS} strokeWidth="2.5" />
      </g>
      <text x="130" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>çevre açı β = gördüğü yayın YARISI</text>
    </svg>
  );
}

/** 5 — Merkez açı vs çevre açı: aynı yayda merkez=2×çevre. */
export function CentralVsInscribedTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Merkez açı ve çevre açı ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Aynı yayı gören: merkez açı = 2 × çevre açı
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yay 80° ise merkez açı 80°, çevre açı 40°</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_DANGER }}>
          İkisini eşit sanmak (merkez=çevre) YANLIŞ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">köşenin merkezde mi çemberde mi olduğu belirleyicidir</text>
    </svg>
  );
}

/** 6 — Thales teoremi: çapı gören çevre açı 90°. */
export function ThalesTheoremDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Thales teoremi">
      <circle cx="130" cy="55" r="40" fill="none" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="90" y1="55" x2="170" y2="55" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="90" y1="55" x2="130" y2="20" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <line x1="170" y1="55" x2="130" y2="20" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="130" y="35" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>90°</text>
      </g>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çap</text>
      <text x="130" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>çapı gören çevre açı her zaman 90°&apos;dir</text>
    </svg>
  );
}

/** 7 — Yay uzunluğu ve dilim alanı: açı/360 oranlaması. */
export function ArcSectorDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Yay uzunluğu ve dilim alanı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          yay uzunluğu = 2πr · (α/360)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tam çevrenin (α/360) kesri</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          dilim alanı = πr² · (α/360)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tam alanın (α/360) kesri — aynı oran, farklı temel formül</text>
    </svg>
  );
}

/** 8 — Teğet özellikleri: değme noktasında yarıçapa dik. */
export function TangentPropertiesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Teğet ve yarıçap dikliği">
      <circle cx="130" cy="55" r="35" fill="none" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="130" y1="55" x2="165" y2="55" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="105" y1="30" x2="225" y2="80" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="180" y="50" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>90°</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>teğet, değme noktasındaki yarıçapa DİKTİR</text>
    </svg>
  );
}

/** 9 — İki teğet uzunluğu: dış noktadan çizilen iki teğet eşittir. */
export function TwoTangentsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İki teğet uzunluğunun eşitliği">
      <circle cx="140" cy="55" r="30" fill="none" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <line x1="40" y1="55" x2="118" y2="30" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="40" y1="55" x2="118" y2="80" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="75" y="38" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>t</text>
        <text x="75" y="78" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>t</text>
      </g>
      <text x="40" y="70" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dış nokta</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="95" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>bir dış noktadan çizilen iki teğet EŞİT uzunluktadır</text>
    </svg>
  );
}
