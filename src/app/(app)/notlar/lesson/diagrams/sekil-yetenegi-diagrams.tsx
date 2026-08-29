import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-27 Şekil Yeteneği için elle çizilmiş, öğretici SVG şemalar. */

/** Küçük bir "L" işaretli üçgen — referans elemanla dönme/yansımayı görünür kılar. */
function MarkedShape({ cx, fill, rotate = 0, flip = false }: { cx: number; fill: string; rotate?: number; flip?: boolean }) {
  const transform = `translate(${cx} 55) rotate(${rotate}) scale(${flip ? -1 : 1} 1)`;
  return (
    <g transform={transform}>
      <polygon points="-22,18 22,18 0,-22" fill={fill} opacity="0.25" stroke={fill} strokeWidth="2" />
      <circle cx="0" cy="-10" r="3" fill={fill} />
    </g>
  );
}

/** 1 — Şekil yeteneğinin doğası: formül yok, görsel-uzamsal muhakeme. */
export function NatureOfShapeAbilityDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Şekil yeteneğinin doğası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Ezberlenecek bir FORMÜL YOK
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">görsel-uzamsal muhakeme ölçülür</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          YÖNTEM: değişen özelliği izole et + eleme yap
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dönme, simetri, açılım — hepsi aynı gözlem mantığı</text>
    </svg>
  );
}

/** 2 — Örüntüde çoklu özellik değişimi: dönme + renk + boyut aynı anda değişebilir. */
export function PatternMultiFeatureDiagram() {
  return (
    <svg viewBox="0 0 280 110" className="h-auto w-full max-w-md text-foreground" aria-label="Şekil örüntüsünde çoklu özellik değişimi">
      <g className={HOVER_HIGHLIGHT}>
        <MarkedShape cx={40} fill={TEACH_PRIMARY} rotate={0} />
        <MarkedShape cx={110} fill={TEACH_WARNING} rotate={90} />
        <MarkedShape cx={180} fill={TEACH_SUCCESS} rotate={180} />
        <text x="240" y="60" textAnchor="middle" className="text-2xl font-bold" style={{ fill: TEACH_DANGER }}>?</text>
      </g>
      <text x="140" y="10" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her adımda: 90° döner VE rengi değişir</text>
      <text x="140" y="100" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>4.: 270° dönmüş + 4. renk (iki özelliği AYRI izle)</text>
    </svg>
  );
}

/** 3 — Tek özellik tuzağı: yalnız dönmeyi görüp renk değişimini kaçırma. */
export function SingleFeatureTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tek özellik tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Yalnız dönme değişiyor&quot; YETERSİZ GÖZLEM
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">renk/dolgu değişimi gözden kaçırılmış olabilir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>
          her özelliği AYRI bir dizi gibi kontrol et
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dönme dizisi + renk dizisi + eleman sayısı dizisi</text>
    </svg>
  );
}

/** 4 — Döndürme: referans eleman (nokta) takip edilerek açı okunur. */
export function RotationDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Döndürme ve referans eleman takibi">
      <g className={HOVER_HIGHLIGHT}>
        <MarkedShape cx={50} fill={TEACH_PRIMARY} rotate={0} />
        <text x="50" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">0°</text>
        <MarkedShape cx={140} fill={TEACH_PRIMARY} rotate={90} />
        <text x="140" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">90° (saat yönü)</text>
        <MarkedShape cx={230} fill={TEACH_PRIMARY} rotate={180} />
        <text x="230" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">180°</text>
      </g>
      <text x="140" y="15" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">nokta işaretli köşeyi takip et — şekil yönü DEĞİŞMEZ</text>
    </svg>
  );
}

/** 5 — Döndürme vs yansıma: rotasyon el yönünü korur, yansıma tersine çevirir. */
export function RotationVsReflectionDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Döndürme ve yansıma farkı">
      <g className={HOVER_HIGHLIGHT}>
        <MarkedShape cx={65} fill={TEACH_PRIMARY} rotate={0} />
        <text x="65" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>orijinal</text>
        <MarkedShape cx={140} fill={TEACH_SUCCESS} rotate={90} />
        <text x="140" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>döndürülmüş (90°)</text>
        <MarkedShape cx={215} fill={TEACH_WARNING} flip />
        <text x="215" textLength="82" lengthAdjust="spacingAndGlyphs" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>yansıtılmış (ayna)</text>
      </g>
      <text x="140" textLength="232" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">döndürmede şekil aynı yönlü çevrilir; yansımada TERS (ayna) görüntü oluşur</text>
    </svg>
  );
}

/** 6 — Katlama ve delme: kat açıldığında delikler simetrik yansır. */
export function FoldPunchDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Katlama ve delme işlemi">
      <g className={HOVER_HIGHLIGHT}>
        <rect x="30" y="20" width="70" height="70" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <circle cx="70" cy="40" r="4" fill={TEACH_WARNING} />
        <text x="65" y="15" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>katlı + delik</text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-lg">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="160" y="20" width="70" height="70" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
        <line x1="195" y1="20" x2="195" y2="90" stroke={TEACH_SUCCESS} strokeWidth="0.5" strokeDasharray="2 2" />
        <circle cx="177" cy="40" r="4" fill={TEACH_WARNING} />
        <circle cx="213" cy="40" r="4" fill={TEACH_WARNING} />
        <text x="195" textLength="122" lengthAdjust="spacingAndGlyphs" y="15" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>açılınca: kat ekseninde YANSIR</text>
      </g>
      <text x="130" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her katlama ekseni, delikleri simetrik olarak çoğaltır</text>
    </svg>
  );
}

/** 7 — Küp açılımı: komşu (bitişik) vs karşılıklı (bir yüz arayla) yüzler. */
export function CubeNetDiagram() {
  const faces = [
    { x: 90, y: 5, n: "1" },
    { x: 90, y: 45, n: "2" },
    { x: 50, y: 45, n: "3" },
    { x: 130, y: 45, n: "4" },
    { x: 90, y: 85, n: "5" },
    { x: 90, y: 125, n: "6" },
  ];
  return (
    <svg viewBox="0 0 220 145" className="h-auto w-full max-w-xs text-foreground" aria-label="Küp açılımı ve karşılıklı yüzler">
      <g className={HOVER_HIGHLIGHT}>
        {faces.map((f) => (
          <rect key={f.n} x={f.x} y={f.y} width="40" height="40" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        ))}
        {faces.map((f) => (
          <text key={f.n} x={f.x + 20} y={f.y + 25} textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
            {f.n}
          </text>
        ))}
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="110" y="143" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>
          1-6 karşılıklı (aralarında 2 var, bir yüz arayla)
        </text>
      </g>
    </svg>
  );
}

/** 8 — Küp açılımında yön (desen dönüklüğü) tuzağı. */
export function CubeNetOrientationTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Küp açılımında desen yönü tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Aynı yüzler komşu mu — DOĞRU soru
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ama bu YETERLİ değil</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          desenin YÖNÜ (dönük mü?) de kontrol edilmeli
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğru yüzde yanlış yönlü desen çeldiricidir</text>
    </svg>
  );
}

/** 9 — Gruptan farklı olanı bulma: dört benzer şekil, biri ince bir farkla ayrılır. */
export function OddOneOutDiagram() {
  return (
    <svg viewBox="0 0 280 90" className="h-auto w-full max-w-md text-foreground" aria-label="Gruptan farklı olanı bulma">
      <g className={HOVER_HIGHLIGHT}>
        <MarkedShape cx={45} fill={TEACH_PRIMARY} rotate={0} />
        <MarkedShape cx={115} fill={TEACH_PRIMARY} rotate={90} />
        <MarkedShape cx={185} fill={TEACH_PRIMARY} rotate={180} />
        <MarkedShape cx={235} fill={TEACH_DANGER} flip />
      </g>
      <text x="140" y="12" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk üçü DÖNDÜRÜLMÜŞ (el yönü aynı), dördüncü YANSITILMIŞ</text>
      <text x="235" y="90" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>farklı</text>
    </svg>
  );
}

/** 10 — Genel strateji: referans nokta seç, adım adım takip et, eleme yap. */
export function GeneralStrategyDiagram() {
  return (
    <svg viewBox="0 0 280 95" className="h-auto w-full max-w-md text-foreground" aria-label="Şekil yeteneğinde genel strateji">
      <g className={HOVER_HIGHLIGHT}>
        {["1. Referans seç", "2. Adım adım takip et", "3. Emin olandan ele"].map((t, i) => (
          <text key={t} x={45 + i * 95} y="30" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="260" y2="42" stroke="currentColor" strokeWidth="1" />
      {[95, 190].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="140" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>tüm 6 soru tipinde aynı iskelet</text>
      <text x="140" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">formül değil, gözlem disiplinidir</text>
    </svg>
  );
}
