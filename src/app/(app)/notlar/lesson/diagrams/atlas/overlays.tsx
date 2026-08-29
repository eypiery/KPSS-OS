import type { ReactNode } from "react";
import type { BaseMapSource } from "./base-maps";
import { createProjector, type Projector } from "./projection";
import { getDiagramMaxWidth, type DiagramKind } from "./diagram-kind";

/**
 * Atlas Teaching System — öğretim katmanı primitifleri.
 *
 * v3.1 (`real-map-utils.tsx`) içinden genelleştirildi: tek fark, sabit
 * Türkiye `projectLatLon`'u yerine her bileşenin açık bir `project: Projector`
 * prop'u alması (bkz. docs/architecture/atlas-teaching-system.md §5.1-5.2 —
 * neden Context değil render-prop kullanıldığının gerekçesi orada).
 *
 * Kurallar (aynı, v3.1'den değişmedi):
 * 1) Bir diyagram = bir fikir.
 * 2) Harita temiz kalır — açıklama metni haritanın ÜZERİNE yazılmaz;
 *    yalnızca ince `LeaderLine` + küçük `GeoNumberBadge` harita üzerinde
 *    kalır, asıl bilgi kartı (`InfoCard`) haritanın KENARINDA durur.
 * 3) Spotlight — konu dışı bölgeler %30-40 opaklığa düşürülür.
 * 4) Hareket hissi — cephe/göç/ilerleyiş `GeoFlowArrow` ile kavisli anlatılır.
 */

const CARD_TITLE_PX = 18;
const CARD_BODY_PX = 16;
const LEGEND_LABEL_PX = 16;

/**
 * Harita kapsayıcısı: base map görselini + viewBox'ı + atıf metnini render
 * eder, öğretim primitiflerine `project` fonksiyonunu render-prop ile verir.
 */
export interface ViewWindow {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AtlasLegendItem {
  number?: number;
  label: string;
  color: string;
}

export interface AtlasPinSpec {
  lat: number;
  lon: number;
  number: number;
  color: string;
  /** CSS piksel — varsayılan 32, üst sınır HER ZAMAN 40 (bkz. kompozisyon kuralı §5.4: rozet ülkeyi kapatmamalı). */
  size?: number;
}

export function AtlasCanvas({
  baseMap,
  title,
  kind,
  viewWindow,
  legend,
  pins,
  children,
}: {
  baseMap: BaseMapSource;
  title?: string;
  /**
   * Diyagramın kullanım amacı — render genişliği ve kompozisyon tavanı
   * buna göre belirlenir (bkz. `diagram-kind.ts`). Her çağıran BİLİNÇLİ
   * seçmeli; varsayılan yok.
   */
  kind: DiagramKind;
  /** @deprecated Artık kullanılmıyor — kart boyutu `aspect-ratio` ile viewBox'tan türetiliyor (bkz. §5.4 kompozisyon notu). Geriye dönük uyumluluk için tip'te kalır, çağıranlar kaldırılabilir. */
  height?: number;
  /**
   * Sabit-piksel rozetler (HTML overlay, `<svg>` DIŞINDA — yüzde bazlı
   * konumlanır). `GeoNumberBadge` (SVG-içi, `project()` ile) haritayla
   * BİRLİKTE büyür/küçülür — bu, sıkı kırpılmış+sınırsız büyüyen "overview"
   * diyagramlarında (ör. Dünya/Kıtalar) rozetin ülkeyi kaplayacak kadar
   * devleşmesine yol açar (gözle doğrulanmış). `pins` bunun yerine kullanılır:
   * boyutu HER ZAMAN sabit CSS piksel (≤40px) kalır, yalnızca KONUMU
   * (yüzde olarak) haritayla orantılı kayar.
   */
  pins?: ReadonlyArray<AtlasPinSpec>;
  /**
   * Haritanın yalnızca bir alt-dikdörtgenini çerçeveler — KIRPMA (yeni bir
   * dosya) değil, KAMERA çerçevelemesi: görsel her zaman tam ve orijinal
   * çözünürlükte render edilir, `project()` her zaman tüm haritaya göre
   * doğru hesaplar; yalnızca kartın gösterdiği pencere daralır. Editoryal
   * kural: "harita kartın tamamını doldurmalı, gereksiz boş alan kalmamalı"
   * — konuyla ilgisiz okyanus/kıta parçalarını dışarıda bırakmak için kullanın.
   */
  viewWindow?: ViewWindow;
  /**
   * Harita YOĞUN gerçek etiket/simge içeriyorsa (ör. tarihsel kampanya
   * haritaları, CIA komşu ülke haritası), açıklama METNİNİ haritanın
   * ÜZERİNE değil, kartın ALTINA bir şerit olarak koyun — bu, kayan
   * `InfoCard`'ın gerçek harita içeriğiyle çakışma riskini yapısal olarak
   * ortadan kaldırır. Haritada yalnızca sayı/renk rozeti kalır.
   */
  legend?: ReadonlyArray<AtlasLegendItem>;
  children: (project: Projector) => ReactNode;
}) {
  const project = createProjector(baseMap.bounds, baseMap.pixelSize);
  const vw = viewWindow ?? { x: 0, y: 0, width: baseMap.pixelSize.width, height: baseMap.pixelSize.height };
  const viewBox = `${vw.x} ${vw.y} ${vw.width} ${vw.height}`;
  // Render genişliği artık `kind` × `format` ikilisinden türetiliyor (bkz.
  // diagram-kind.ts) — yalnızca format yeterli değildi: "detail" sınıfı
  // vektör olsa bile sınırsız büyütülürse kompozisyon bozulur (görsel kanıt).
  const maxWidth = getDiagramMaxWidth(kind, baseMap.format, vw.width);
  // Kritik düzeltme (görsel kanıtla bulundu): sabit piksel `height` + sınırsız
  // genişlik kombinasyonu konteyner en-boy oranını viewBox'tan saptırıyordu —
  // `slice` bu durumda beklenenden ÇOK daha fazla dikey kırpma yapıyor (ör.
  // Kıtalar diyagramında Türkiye kadraj dışına düşüyordu). `aspect-ratio`
  // konteyner oranını HER ZAMAN viewBox'la birebir eşitler — `height` prop'u
  // artık sabit piksel yüksekliği DEĞİL, yalnızca bir üst sınırdır (raster
  // kaynaklarda zaten `maxWidth` ile doğal çözünürlüğe sabitlendiği için hiç
  // devreye girmez; vektörde harita mevcut genişliği doldururken orantılı
  // büyür/küçülür, kırpma sürprizi olmaz).
  const aspectRatio = `${vw.width} / ${vw.height}`;

  return (
    <div
      data-atlas-diagram="true"
      className="w-full overflow-hidden rounded-2xl border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)]"
      // `containerType: inline-size` — bilgi kartı/lejant yazı boyutu bu
      // konteynerin GERÇEK render genişliğine göre (`cqw`) ölçeklenir, harita
      // büyüdükçe (atlas-layout geniş sayfada) kart da orantılı büyür,
      // küçük "detail" kartında ise okunaklı asgari boyutta kalır.
      style={{ ...(maxWidth ? { maxWidth, marginInline: "auto" } : {}), containerType: "inline-size" }}
    >
      {title && (
        <div className="border-b border-border bg-gradient-to-r from-muted/70 to-muted/40 px-4 py-2.5 text-sm font-semibold tracking-tight text-foreground">
          {title}
        </div>
      )}
      <div className="relative bg-card" style={{ aspectRatio }}>
        <svg viewBox={viewBox} preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label={baseMap.label}>
          <image
            href={baseMap.assetPath}
            x={0}
            y={0}
            width={baseMap.pixelSize.width}
            height={baseMap.pixelSize.height}
            preserveAspectRatio="none"
          />
          {children(project)}
        </svg>
        {pins?.map((pin) => {
          const p = project(pin.lat, pin.lon);
          const leftPct = ((p.x - vw.x) / vw.width) * 100;
          const topPct = ((p.y - vw.y) / vw.height) * 100;
          const size = Math.min(pin.size ?? 32, 40);
          return (
            <div
              key={`${pin.lat}-${pin.lon}-${pin.number}`}
              className="absolute flex shrink-0 items-center justify-center rounded-full font-bold"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: size,
                height: size,
                fontSize: size * 0.44,
                backgroundColor: pin.color,
                color: "var(--background)",
                border: "2px solid var(--background)",
                boxShadow: "0 2px 4px rgb(0 0 0 / 0.35)",
                transform: "translate(-50%, -50%)",
              }}
            >
              {pin.number}
            </div>
          );
        })}
        <span className="absolute bottom-1 right-1.5 rounded bg-background/80 px-1.5 py-0.5 text-[9px] text-muted-foreground">
          {baseMap.attribution}
        </span>
      </div>
      {legend && (
        <div
          className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-border px-4 py-3"
          style={{ fontSize: "clamp(13px, 1.6cqw, 22px)" }}
        >
          {legend.map((item) => (
            <span key={item.label} className="flex items-center gap-1.5 font-semibold" style={{ color: item.color }}>
              {item.number !== undefined && (
                <span
                  className="flex shrink-0 items-center justify-center rounded-full font-bold"
                  style={{
                    backgroundColor: item.color,
                    color: "var(--background)",
                    width: "clamp(18px, 1.8cqw, 26px)",
                    height: "clamp(18px, 1.8cqw, 26px)",
                    fontSize: "clamp(10px, 1.1cqw, 14px)",
                  }}
                >
                  {item.number}
                </span>
              )}
              {item.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Spotlight (v3 — dairesel maske, yumuşak kenarlı): odak dışındaki TÜM
 * haritayı tek bir yarı saydam katmanla soluklaştırır, yalnızca odak
 * NOKTASI çevresindeki YUVARLAK bir alan (yarıçapı `radiusPx`, kenarı
 * `featherPx` kadar yumuşatılmış — sert geometrik kenar yerine gerçek bir
 * "spot ışığı" hissi) net bırakılır. `AtlasCanvas`'ın `children(project)`
 * çağrısının EN BAŞINDA render edilmeli. `children` ALMAZ — aynı içeriği
 * iki kez basma hatası yapısal olarak imkânsız.
 */
export function MapSpotlight({
  project,
  center,
  radiusPx,
  featherPx = 40,
  maskId,
  dimOpacity = 0.6,
  mapWidth,
  mapHeight,
}: {
  project: Projector;
  center: { lat: number; lon: number };
  radiusPx: number;
  featherPx?: number;
  maskId: string;
  dimOpacity?: number;
  /** Dim katmanının kaplayacağı alan — `BASE_MAPS[id].pixelSize` ile aynı olmalı. */
  mapWidth: number;
  mapHeight: number;
}) {
  const { x, y } = project(center.lat, center.lon);
  const gradientId = `${maskId}-gradient`;
  return (
    <>
      <defs>
        <radialGradient id={gradientId}>
          <stop offset="0%" stopColor="black" />
          <stop offset={`${Math.max(0, (radiusPx - featherPx) / radiusPx) * 100}%`} stopColor="black" />
          <stop offset="100%" stopColor="white" />
        </radialGradient>
        <mask id={maskId}>
          <rect x={0} y={0} width={mapWidth} height={mapHeight} fill="white" />
          <circle cx={x} cy={y} r={radiusPx} fill={`url(#${gradientId})`} />
        </mask>
      </defs>
      <rect x={0} y={0} width={mapWidth} height={mapHeight} fill="black" fillOpacity={dimOpacity} mask={`url(#${maskId})`} />
    </>
  );
}

/** Numaralı işaret — haritanın ÜZERİNDE kalan tek metin-dışı öğe. */
export function GeoNumberBadge({
  project,
  lat,
  lon,
  number,
  color,
}: {
  project: Projector;
  lat: number;
  lon: number;
  number: number;
  color: string;
}) {
  const { x, y } = project(lat, lon);
  return (
    <g style={{ filter: "drop-shadow(0 2px 4px rgb(0 0 0 / 0.35))" }}>
      <circle cx={x} cy={y} r={13} style={{ fill: color }} stroke="var(--background)" strokeWidth={2.5} />
      <text x={x} y={y + 5} textAnchor="middle" className="text-[14px] font-bold" style={{ fill: "var(--background)" }}>
        {number}
      </text>
    </g>
  );
}

/** Haritadan bilgi kartına uzanan ince bağlantı çizgisi — kart ayrı çizilir. */
export function LeaderLine({
  project,
  from,
  to,
  color,
}: {
  project: Projector;
  from: { lat: number; lon: number };
  to: { x: number; y: number };
  color: string;
}) {
  const p = project(from.lat, from.lon);
  return <line x1={p.x} y1={p.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />;
}

/**
 * Bilgi kartı: gerçek HTML/CSS (foreignObject) ile çizilen, atlas
 * kalitesinde açıklama kartı — haritanın KENARINDA durur, üzerine yazılmaz.
 * `project` almaz — konumu zaten harita-dışı bir sabit piksel (x/y).
 */
export function InfoCard({
  x,
  y,
  width = 220,
  height,
  number,
  title,
  text,
  color,
}: {
  x: number;
  y: number;
  width?: number;
  height?: number;
  number?: number;
  title: string;
  text?: string;
  color: string;
}) {
  const h = height ?? (text ? 96 : 56);
  return (
    <foreignObject x={x} y={y} width={width} height={h} style={{ overflow: "visible" }}>
      <div
        // @ts-expect-error -- xmlns gerekli (foreignObject içinde XHTML), React tip tanımında yok
        xmlns="http://www.w3.org/1999/xhtml"
        className="flex flex-col gap-1 rounded-2xl border border-border bg-background/95 p-3 shadow-[0_6px_20px_rgb(0,0,0,0.22)]"
      >
        <div className="flex items-center gap-2.5">
          {number !== undefined && (
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
              style={{ backgroundColor: color, color: "var(--background)" }}
            >
              {number}
            </span>
          )}
          <span className="leading-tight font-semibold" style={{ color, fontSize: CARD_TITLE_PX }}>
            {title}
          </span>
        </div>
        {text && (
          <p className="leading-snug text-muted-foreground" style={{ fontSize: CARD_BODY_PX }}>
            {text}
          </p>
        )}
      </div>
    </foreignObject>
  );
}

/** İki coğrafi nokta arasında düz ok (kısa mesafe, kesin yön: cephe, akarsu vb.). */
export function GeoArrow({
  project,
  from,
  to,
  color,
  strokeWidth = 3.5,
  dashed = false,
  markerId,
}: {
  project: Projector;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  color: string;
  strokeWidth?: number;
  dashed?: boolean;
  markerId: string;
}) {
  const p1 = project(from.lat, from.lon);
  const p2 = project(to.lat, to.lon);
  return (
    <>
      <defs>
        <marker id={markerId} markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: color }} />
        </marker>
      </defs>
      <line
        x1={p1.x}
        y1={p1.y}
        x2={p2.x}
        y2={p2.y}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={dashed ? "10 7" : undefined}
        markerEnd={`url(#${markerId})`}
      />
    </>
  );
}

/**
 * Organik (kavisli) ok — göç akışı, ilerleyiş rotası, geri çekilme, kuşatma
 * gibi "hareket hissi" gereken uzun mesafeler için.
 */
export function GeoFlowArrow({
  project,
  from,
  to,
  color,
  strokeWidth = 4,
  curve = 0.18,
  markerId,
}: {
  project: Projector;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  color: string;
  strokeWidth?: number;
  /** Kavis şiddeti: 0 düz çizgi, ~0.15-0.3 belirgin kavis. */
  curve?: number;
  markerId: string;
}) {
  const p1 = project(from.lat, from.lon);
  const p2 = project(to.lat, to.lon);
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const cx = mx - dy * curve;
  const cy = my + dx * curve;
  return (
    <>
      <defs>
        <marker id={markerId} markerWidth="11" markerHeight="11" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: color }} />
        </marker>
      </defs>
      <path
        d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        markerEnd={`url(#${markerId})`}
      />
    </>
  );
}

/** Bölgesel vurgu / kontrol-işgal alanı: lat/lon köşe noktalarından oluşan serbest çokgen (yarı saydam). */
export function GeoRegionHighlight({
  project,
  points,
  color,
  opacity = 0.26,
}: {
  project: Projector;
  points: ReadonlyArray<{ lat: number; lon: number }>;
  color: string;
  opacity?: number;
}) {
  const pts = points.map((p) => project(p.lat, p.lon)).map((p) => `${p.x},${p.y}`).join(" ");
  return <polygon points={pts} style={{ fill: color, fillOpacity: opacity }} stroke={color} strokeWidth={1.25} strokeOpacity={0.55} />;
}

/**
 * Yayılma alanı (heat-map hissi): bir merkezden dışa doğru yumuşayan
 * radyal gradyanlı leke — deprem etki alanı, göç yayılımı gibi "keskin
 * sınırı olmayan" olguları anlatır.
 */
export function GeoSpreadZone({
  project,
  lat,
  lon,
  radius,
  color,
  gradientId,
}: {
  project: Projector;
  lat: number;
  lon: number;
  radius: number;
  color: string;
  gradientId: string;
}) {
  const { x, y } = project(lat, lon);
  return (
    <>
      <defs>
        <radialGradient id={gradientId}>
          <stop offset="0%" stopColor={color} stopOpacity={0.5} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={x} cy={y} r={radius} fill={`url(#${gradientId})`} />
    </>
  );
}

/**
 * Katman lejantı (yalnızca sentez/final diyagramlarında kullanılır — bilinçli
 * çoklu katman istisnası): aynı harita üzerine kaç farklı bilgi katmanının
 * bindirildiğini gösteren atlas tarzı gösterge kartı. `project` almaz —
 * konumu harita-dışı sabit piksel.
 */
export function MapLayerLegend({
  x,
  y,
  width = 232,
  layers,
}: {
  x: number;
  y: number;
  width?: number;
  layers: ReadonlyArray<{ label: string; color: string }>;
}) {
  const rowHeight = 27;
  const height = layers.length * rowHeight + 20;
  return (
    <foreignObject x={x} y={y} width={width} height={height} style={{ overflow: "visible" }}>
      <div
        // @ts-expect-error -- xmlns gerekli (foreignObject içinde XHTML), React tip tanımında yok
        xmlns="http://www.w3.org/1999/xhtml"
        className="flex flex-col gap-1.5 rounded-2xl border border-border bg-background/95 p-3 shadow-[0_6px_20px_rgb(0,0,0,0.22)]"
      >
        {layers.map((l) => (
          <div key={l.label} className="flex items-center gap-2.5">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
            <span className="font-medium text-foreground" style={{ fontSize: LEGEND_LABEL_PX }}>
              {l.label}
            </span>
          </div>
        ))}
      </div>
    </foreignObject>
  );
}
