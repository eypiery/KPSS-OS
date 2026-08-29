import type { ReactNode } from "react";

/**
 * Premium Lesson Standard v3.1 — "atlas öğretim dili".
 *
 * Hedef: Wikipedia ekran görüntüsü DEĞİL; National Geographic Education /
 * Esri StoryMaps / ArcGIS Atlas hissi. Kurallar:
 *
 * 1) BİR DİYAGRAM = BİR FİKİR. Her bölüm diyagramı tek bir kavramı öğretir
 *    (yalnızca konum, yalnızca neden, yalnızca sonuç, yalnızca karşılaştırma).
 *    Sayfa başı `overviewDiagram` istisnadır (5 saniyelik özet/teaser);
 *    sentez (worked-question) diyagramı da istisnadır (bilinçli, kontrollü
 *    çoklu katman — "hepsi birleşince ne oluyor" sorusunun cevabı).
 * 2) HARİTA TEMİZ KALIR. Hiçbir açıklama metni doğrudan haritanın üzerine
 *    yazılmaz. Yalnızca: haritanın üzerinde ince bir `LeaderLine` + küçük
 *    bir `GeoNumberBadge` bulunur; asıl bilgi kartı (`InfoCard`) haritanın
 *    KENARINDA ayrı bir "atlas rayı"nda durur — gerçek HTML/CSS ile
 *    (foreignObject), 16-18px okunabilir tipografi, gölge, yuvarlak köşe.
 * 3) SPOTLIGHT. Konu dışı bölgeler `MapSpotlight` ile %30-40 opaklığa
 *    düşürülür; yalnızca anlatılan bölge %100 kalır — dikkat tek noktaya
 *    yönlendirilir.
 * 4) HAREKET HİSSİ. Cephe/göç/ilerleyiş gibi süreçler düz çizgi değil,
 *    `GeoFlowArrow` ile hafif kavisli, akış hissi veren rotalarla anlatılır.
 *
 * Kaynak: Wikimedia Commons, "Turkey location map" / "Turkey relief
 * location map" — NordNordWest (+ rölyef sürümünde Uwe Dedering),
 * CC BY-SA 3.0 + GFDL 1.2. Her iki dosya da AYNI equirectangular
 * projeksiyonu ve sınır kutusunu kullanır (42.5°K-35.5°K, 25.4°D-45.0°D).
 * Her iki dosya da hiçbir baskılı yazı içermez — tüm etiketler bizim
 * katmanımızdan gelir (bu yüzden her zoom seviyesinde keskindir ve
 * gereksiz şehir/dağ ismi kalabalığı hiç oluşmaz). Tarih konularında
 * Anadolu dışına çıkan içerik için ayrı temel haritalar (Orta Asya,
 * Balkanlar, Osmanlı sınırları vb.) konuya özel araştırılıp eklenecek.
 */

export const TURKEY_MAP_BOUNDS = {
  latMax: 42.5,
  latMin: 35.5,
  lonMin: 25.4,
  lonMax: 45.0,
  width: 1579.4531,
  height: 677.31348,
} as const;

/** Enlem/boylamı gerçek haritanın piksel (SVG viewBox) koordinatına çevirir. */
export function projectLatLon(lat: number, lon: number): { x: number; y: number } {
  const { latMax, latMin, lonMin, lonMax, width, height } = TURKEY_MAP_BOUNDS;
  return {
    x: ((lon - lonMin) / (lonMax - lonMin)) * width,
    y: ((latMax - lat) / (latMax - latMin)) * height,
  };
}

export const TURKEY_REAL_MAP_VIEWBOX = `0 0 ${TURKEY_MAP_BOUNDS.width} ${TURKEY_MAP_BOUNDS.height}`;

/** Rölyef (yükselti/gölgelendirme) tabanlı gerçek harita — topoğrafya/yükselti konuları için. */
export function RealTurkeyReliefBase() {
  return (
    <image
      href="/maps/turkey-relief-location-map.jpg"
      x={0}
      y={0}
      width={TURKEY_MAP_BOUNDS.width}
      height={TURKEY_MAP_BOUNDS.height}
      preserveAspectRatio="none"
    />
  );
}

/** Boş (düz) konum haritası — idari/bölgesel/tarihsel/siyasi konum konuları için. */
export function RealTurkeyBlankBase() {
  return (
    <image
      href="/maps/turkey-location-map.svg"
      x={0}
      y={0}
      width={TURKEY_MAP_BOUNDS.width}
      height={TURKEY_MAP_BOUNDS.height}
      preserveAspectRatio="none"
    />
  );
}

/**
 * Premium, tam genişlikte harita kartı: başlık şeridi (tek cümlelik "bu
 * diyagram ne anlatıyor") + gerçek harita. Atıf artık `AtlasMap`'in kendi
 * içinde (sağ alt köşede) gösterilir; bu kart yalnızca başlık + çerçeve
 * sağlar. `relief` parametresi eski statik-görsel dönemden kalan, artık
 * kullanılmayan bir bayrak — geriye dönük uyumluluk için opsiyonel kaldı.
 */
export function MapFrame({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
  relief?: boolean;
}) {
  return (
    <div className="w-full overflow-hidden rounded-2xl border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)]">
      {title && (
        <div className="border-b border-border bg-gradient-to-r from-muted/70 to-muted/40 px-4 py-2.5 text-sm font-semibold tracking-tight text-foreground">
          {title}
        </div>
      )}
      <div className="bg-card">{children}</div>
    </div>
  );
}

/**
 * Spotlight: konu dışı bölgeleri soluklaştırır (%30-40 opaklık), yalnızca
 * anlatılan odak bölgeyi (lat/lon çokgeni) %100 net bırakır. Dikkati tek
 * noktaya yönlendirmenin ana aracı.
 */
export function MapSpotlight({
  children,
  focus,
  clipId,
  dimOpacity = 0.32,
}: {
  children: ReactNode;
  focus: ReadonlyArray<{ lat: number; lon: number }>;
  clipId: string;
  dimOpacity?: number;
}) {
  const clipPoints = focus.map((p) => projectLatLon(p.lat, p.lon)).map((p) => `${p.x},${p.y}`).join(" ");
  return (
    <>
      <g opacity={dimOpacity}>{children}</g>
      <defs>
        <clipPath id={clipId}>
          <polygon points={clipPoints} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{children}</g>
    </>
  );
}

/** Numaralı işaret — haritanın ÜZERİNDE kalan tek şey (marker), metin değil. */
export function GeoNumberBadge({ lat, lon, number, color }: { lat: number; lon: number; number: number; color: string }) {
  const { x, y } = projectLatLon(lat, lon);
  return (
    <g style={{ filter: "drop-shadow(0 2px 4px rgb(0 0 0 / 0.35))" }}>
      <circle cx={x} cy={y} r={13} style={{ fill: color }} stroke="var(--background)" strokeWidth={2.5} />
      <text x={x} y={y + 5} textAnchor="middle" className="text-[14px] font-bold" style={{ fill: "var(--background)" }}>
        {number}
      </text>
    </g>
  );
}

/** Haritadan bilgi kartına uzanan ince bağlantı çizgisi (leader line) — kart ayrı çizilir. */
export function LeaderLine({
  from,
  to,
  color,
}: {
  from: { lat: number; lon: number };
  to: { x: number; y: number };
  color: string;
}) {
  const p = projectLatLon(from.lat, from.lon);
  return <line x1={p.x} y1={p.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />;
}

/**
 * Bilgi kartı (InfoCard): gerçek HTML/CSS (foreignObject) ile çizilen,
 * atlas kalitesinde açıklama kartı — haritanın KENARINDA durur, üzerine
 * yazılmaz. 16-18px tipografi, gölge, yuvarlak köşe, tutarlı tipografi.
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
  const h = height ?? (text ? 92 : 52);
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
          <span className="text-[17px] leading-tight font-semibold" style={{ color }}>
            {title}
          </span>
        </div>
        {text && <p className="text-[15px] leading-snug text-muted-foreground">{text}</p>}
      </div>
    </foreignObject>
  );
}

/** İki coğrafi nokta arasında düz ok (kısa mesafe, kesin yön: cephe, akarsu vb.). */
export function GeoArrow({
  from,
  to,
  color,
  strokeWidth = 3.5,
  dashed = false,
  markerId,
}: {
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  color: string;
  strokeWidth?: number;
  dashed?: boolean;
  markerId: string;
}) {
  const p1 = projectLatLon(from.lat, from.lon);
  const p2 = projectLatLon(to.lat, to.lon);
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
 * gibi "hareket hissi" gereken uzun mesafeler için; düz çizgi yerine hafif
 * kavisli bir yol kullanarak akış/devinim izlenimi verir.
 */
export function GeoFlowArrow({
  from,
  to,
  color,
  strokeWidth = 4,
  curve = 0.18,
  markerId,
}: {
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  color: string;
  strokeWidth?: number;
  /** Kavis şiddeti: 0 düz çizgi, ~0.15-0.3 belirgin kavis. */
  curve?: number;
  markerId: string;
}) {
  const p1 = projectLatLon(from.lat, from.lon);
  const p2 = projectLatLon(to.lat, to.lon);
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
  points,
  color,
  opacity = 0.26,
}: {
  points: ReadonlyArray<{ lat: number; lon: number }>;
  color: string;
  opacity?: number;
}) {
  const pts = points.map((p) => projectLatLon(p.lat, p.lon)).map((p) => `${p.x},${p.y}`).join(" ");
  return <polygon points={pts} style={{ fill: color, fillOpacity: opacity }} stroke={color} strokeWidth={1.25} strokeOpacity={0.55} />;
}

/**
 * Yayılma alanı (heat-map hissi): bir merkezden dışa doğru yumuşayan
 * radyal gradyanlı leke — deprem etki alanı, göç yayılımı gibi "keskin
 * sınırı olmayan" olguları anlatır.
 */
export function GeoSpreadZone({
  lat,
  lon,
  radius,
  color,
  gradientId,
}: {
  lat: number;
  lon: number;
  radius: number;
  color: string;
  gradientId: string;
}) {
  const { x, y } = projectLatLon(lat, lon);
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
 * Katman lejantı (yalnızca sentez/final diyagramlarında kullanılır — bunlar
 * bilinçli çoklu katman istisnasıdır): aynı harita üzerine kaç farklı bilgi
 * katmanının bindirildiğini gösteren, atlas tarzı bir gösterge kartı.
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
  const rowHeight = 26;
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
            <span className="text-[15px] font-medium text-foreground">{l.label}</span>
          </div>
        ))}
      </div>
    </foreignObject>
  );
}
