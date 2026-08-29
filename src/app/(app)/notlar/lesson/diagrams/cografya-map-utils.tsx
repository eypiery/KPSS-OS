import type { ReactNode } from "react";
import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/**
 * Coğrafya modülü (Premium Lesson Standard v1.2) için paylaşılan
 * TÜRKİYE HARİTASI iskeleti. Coğrafya "harita" dersidir — bilgi kutu/kural
 * olarak değil, Türkiye siluetinin ÜZERİNE renkli bölge/ok/akış olarak
 * anlatılır. Bu dosya, sadeleştirilmiş (low-poly ama tanınabilir) tek bir
 * Türkiye ana hat yolunu ve bunu güvenle dolduran yardımcıları tüm COG-*
 * diyagramlarının paylaşması için tanımlar (DRY — görev talimatı #11).
 *
 * viewBox: 0 0 500 200 (Türkiye'nin gerçek en-boy oranına ~2.5:1 yakın).
 */
export const TURKEY_VIEWBOX = "0 0 500 200";

export const TURKEY_OUTLINE_PATH =
  "M79,27 L140,15 L200,5 L235,2 L270,8 L330,10 L395,15 L410,20 L430,45 L460,70 L487,85 L490,110 L475,140 L400,143 L340,145 L300,150 L280,165 L260,155 L230,148 L200,152 L160,158 L125,152 L95,158 L70,148 L50,152 L30,138 L45,120 L20,110 L35,95 L10,85 L30,75 L15,60 L25,45 L10,30 L45,22 Z";

export const TURKEY_CLIP_ID = "turkey-map-clip";

/** Türkiye'nin ana hattı — dolgu her zaman `<TurkeyRegionClip>` içindeki katmanlarla gelir. */
export function TurkeyOutline({ strokeWidth = 1.5 }: { strokeWidth?: number }) {
  return (
    <path
      d={TURKEY_OUTLINE_PATH}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      className="text-muted-foreground"
    />
  );
}

/**
 * Türkiye silueti içine güvenle (taşırmadan) renkli bölge/bant çizmek için
 * clipPath sağlayıcı. Çocuklarını `defs` + `clipPath="url(#...)"` ile sarar;
 * kullanım: `<TurkeyRegionClip>{...renkli banttlar...}</TurkeyRegionClip>`.
 */
export function TurkeyRegionClip({ children }: { children: ReactNode }) {
  return (
    <>
      <defs>
        <clipPath id={TURKEY_CLIP_ID}>
          <path d={TURKEY_OUTLINE_PATH} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${TURKEY_CLIP_ID})`}>{children}</g>
    </>
  );
}

/** Bir bölge etiketi + nokta — haritanın üzerine iğnelenmiş kısa isim. */
export function MapLabel({
  x,
  y,
  text,
  color = TEACH_PRIMARY,
  anchor = "middle",
}: {
  x: number;
  y: number;
  text: string;
  color?: string;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <g className={HOVER_HIGHLIGHT}>
      <circle cx={x} cy={y} r={2.5} style={{ fill: color }} />
      <text x={x} y={y - 5} textAnchor={anchor} className="text-[8px] font-semibold" style={{ fill: color }}>
        {text}
      </text>
    </g>
  );
}

/** Bölge renk sabitleri — iklim/bitki örtüsü/nüfus gibi kategorik dağılımlarda tutarlı kullanılır. */
export const REGION_COLORS = {
  karadeniz: TEACH_SUCCESS,
  akdenizEge: TEACH_WARNING,
  karasal: TEACH_DANGER,
  marmara: TEACH_PRIMARY,
} as const;
