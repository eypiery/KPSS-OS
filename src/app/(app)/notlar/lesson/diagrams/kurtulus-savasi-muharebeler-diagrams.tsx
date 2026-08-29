import type { ReactNode } from "react";
import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import {
  AtlasCanvas,
  AtlasTimeline,
  BASE_MAPS,
  GeoFlowArrow,
  GeoNumberBadge,
  MapSpotlight,
  type AtlasLegendItem,
  type DiagramKind,
  type ViewWindow,
} from "./atlas";

/**
 * TAR-10 Kurtuluş Savaşı: Muharebeler ve Antlaşmalar — Atlas Teaching System
 * pilotu, editoryal kalite geçişi (bkz. docs/architecture/
 * atlas-teaching-system.md). MapLibre GL JS motoru (v3.2) tamamen terk
 * edildi; hiçbir harita motoru yok, yalnızca gerçek statik harita + SVG
 * öğretim katmanı.
 *
 * EDİTORYAL DÜZELTME (görsel QA turu): kampanya haritası gerçek yer adı/
 * tarih etiketleriyle ZATEN yoğun — kayan `InfoCard` bu etiketlerin üzerine
 * biniyordu. Çözüm: haritada yalnızca küçük numaralı rozet kalır, açıklama
 * metni `AtlasCanvas`/`HistoricalCampaignMap`'in ALTINDAKİ lejant şeridine
 * taşındı (bkz. `legend` prop) — Komşular (COG-01) diyagramında zaten
 * kanıtlanmış desen. Ayrıca kampanya haritasının kendi İngilizce lejant
 * kutusunu (sağ-alt köşe) kesin dışarıda bırakmak için pencereler geniş
 * güvenlik payıyla yeniden hesaplandı.
 *
 * - Türkiye (blank/rölyef): NordNordWest, `BASE_MAPS` kaydı — Üç Cephe (tüm
 *   ülke gerekli) ve Sakarya (Ankara-Polatlı'ya çerçevelenir + dairesel
 *   spotlight).
 * - Yunan-Türk Savaşı kampanya haritası: Alexikoua, "Greco-Turkish War
 *   1919-1922.svg", CC BY-SA 3.0 — İnönü, Kütahya-Eskişehir, Büyük Taarruz
 *   ve sayfa özeti zaten bu haritada gerçek tarih/muharebe etiketleriyle
 *   işaretli. Doğu (Kars) ve Güney (Gaziantep) cepheleri bu haritanın
 *   kapsamı dışında kalır — Üç Cephe bölümünde gerçek Türkiye haritasında
 *   ayrıca gösterilir.
 *
 * Antlaşma karşılaştırmaları ve saf kavramsal ayrımlar (ateşkes vs barış,
 * savunma vs saldırı) coğrafyaya bağlı olmadığı için yapısal SVG olarak kalır.
 */

const KARS = { lat: 40.61, lon: 43.1 };
const GAZIANTEP = { lat: 37.07, lon: 37.38 };
const IZMIR = { lat: 38.42, lon: 27.14 };
const ANKARA = { lat: 39.93, lon: 32.85 };
const POLATLI = { lat: 39.58, lon: 32.15 };

/**
 * Kampanya haritası (Greco_Turkish_War_1919-1922.svg) üzerindeki piksel
 * konumları — gerçek tarayıcı render'ından (kalibrasyon sayfası, `<svg
 * width="1100" height="778">` aynı çizimle) doğrudan ölçüldü. Sharp/CLI
 * rasterizasyonu bu viewBox'sız SVG'yi tarayıcıdan FARKLI ölçeklendiriyordu
 * — ilk QA turunda yanlış hizalanmış rozetlerin nedeni buydu.
 */
const HIST_INONU = { x: 550, y: 235 };
const HIST_ESKISEHIR = { x: 568, y: 297 };
const HIST_KUTAHYA = { x: 535, y: 325 };
const HIST_AFYON = { x: 555, y: 393 };
const HIST_DUMLUPINAR = { x: 583, y: 449 };
const HIST_IZMIR = { x: 207, y: 459 };

const HISTORICAL_MAP_W = 1100;
const HISTORICAL_MAP_H = 778;
const HISTORICAL_MAP_ATTRIBUTION = '© Alexikoua, Wikimedia Commons, CC BY-SA 3.0 — "Greco-Turkish War 1919-1922"';

/**
 * Kampanya haritası kapsayıcısı: `AtlasCanvas` ile aynı "viewWindow = kamera,
 * kırpma değil" + "legend = harita altı şerit" desenleri. Piksel
 * koordinatları gerçek TARAYICI ekran görüntüleriyle kalibre edildi (kaynak
 * SVG'nin viewBox'sız olması nedeniyle tarayıcı/rasterize araçları arasında
 * küçük ölçek farkları olabiliyor — sharp ile önizleme yerine doğrudan
 * render edilmiş sonuç referans alındı).
 */
interface HistPinSpec {
  x: number;
  y: number;
  number: number;
  color: string;
  /** CSS piksel — varsayılan 32, üst sınır HER ZAMAN 40 (bkz. kompozisyon kuralı: rozet ülkeyi/muharebe ikonunu kapatmasın). */
  size?: number;
}

function HistoricalCampaignMap({
  title,
  kind,
  children,
  viewWindow,
  legend,
  pins,
}: {
  title: string;
  /** Sınıflandırma bkz. `atlas/diagram-kind.ts` — genişlik/kompozisyon tavanı buna göre belirlenir. */
  kind: DiagramKind;
  children?: ReactNode;
  viewWindow?: ViewWindow;
  legend?: ReadonlyArray<AtlasLegendItem>;
  /** Sabit-piksel rozetler (HTML overlay) — bkz. `AtlasCanvas`'ın `pins` prop dokümantasyonu, aynı gerekçe. */
  pins?: ReadonlyArray<HistPinSpec>;
}) {
  const vw = viewWindow ?? { x: 0, y: 0, width: HISTORICAL_MAP_W, height: HISTORICAL_MAP_H };
  // ÖNEMLİ İSTİSNA — bu kaynak `getDiagramMaxWidth`'in genel "overview/
  // regional = sınırsız" kuralına UYMAZ: paylaşılan kural, kind=overview'in
  // haritanın TAM doğal kapsamını gösterdiğini varsayar (ör. tüm Türkiye/
  // Dünya haritası — bu durumda büyütmek meşru, kırpma sınırı yok). Ama bu
  // kampanya haritasının HİÇBİR diyagramı tam kapsamı göstermez — hepsi bir
  // KIRPMA (İnönü %25, Büyük Taarruz %42, sayfa özeti %46'sı — 1100 birimlik
  // kaynağın). Sınırsız bırakınca (gözle doğrulanmış, 1920px) sayfa özeti
  // ~1900px'e kadar büyüyüp etiketleri kadraj dışına düşürüyor — "büyük
  // harita" değil "aşırı zumlanmış ekran görüntüsü" hissi. Bu yüzden BURADA,
  // paylaşılan fonksiyon yerine, kırpma oranına göre kademeli bir tavan
  // kullanılır — overview/regional yine de detail'den belirgin daha geniş
  // kalır (atlas dengesi), ama sınırsız değildir.
  const historicalCropMultiplier = kind === "detail" ? 1.5 : kind === "regional" ? 2.0 : 2.3;
  const maxWidth = vw.width * historicalCropMultiplier;
  return (
    <div
      data-atlas-diagram="true"
      style={{ ...(maxWidth ? { maxWidth, marginInline: "auto" } : {}), containerType: "inline-size" }}
      className="w-full overflow-hidden rounded-2xl border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)]"
    >
      <div className="border-b border-border bg-gradient-to-r from-muted/70 to-muted/40 px-4 py-2.5 text-sm font-semibold tracking-tight text-foreground">
        {title}
      </div>
      <div className="relative bg-card" style={{ aspectRatio: `${vw.width} / ${vw.height}` }}>
        <svg viewBox={`${vw.x} ${vw.y} ${vw.width} ${vw.height}`} preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label={title}>
          <image href="/maps/tarih/greco-turkish-war-1919-1922.svg" x={0} y={0} width={HISTORICAL_MAP_W} height={HISTORICAL_MAP_H} preserveAspectRatio="none" />
          {/* Kaynağın kendi İngilizce lejant kutuları YALNIZCA iki dar bantta yaşar: üst-sağ
              başlık/renk anahtarı (y:0-160) ve alt-sağ muharebe tarihi lejantı (y:545-778) —
              kalibrasyon: bkz. dosya başı not. Editoryal düzeltme: bu örtü ÖNCEDEN tüm yüksekliği
              (y:0-778) kaplıyordu, bu da Eskişehir/Afyon Karahisar gibi ORTA yükseklikteki gerçek
              harita etiketlerini de (lejantla hiç ilgisi olmadığı hâlde) siliyordu — Genel Özet ve
              Büyük Taarruz'daki "kelime ortasından kesilme" hatasının asıl nedeni buydu. İki dar
              bant, yalnızca gerçek lejant kutularını gizler; aradaki gerçek harita içeriği açık kalır. */}
          <rect x={675} y={0} width={425} height={160} fill="var(--color-card)" />
          <rect x={675} y={545} width={425} height={233} fill="var(--color-card)" />
          {children}
        </svg>
        {pins?.map((pin) => {
          const leftPct = ((pin.x - vw.x) / vw.width) * 100;
          const topPct = ((pin.y - vw.y) / vw.height) * 100;
          const size = Math.min(pin.size ?? 32, 40);
          return (
            <div
              key={`${pin.x}-${pin.y}-${pin.number}`}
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
                boxShadow: "0 2px 4px rgb(0 0 0 / 0.5)",
                transform: "translate(-50%, -50%)",
              }}
            >
              {pin.number}
            </div>
          );
        })}
        <span className="absolute right-1.5 bottom-1 rounded bg-background/80 px-1.5 py-0.5 text-[9px] text-muted-foreground">{HISTORICAL_MAP_ATTRIBUTION}</span>
      </div>
      {legend && (
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-border px-4 py-3" style={{ fontSize: "clamp(13px, 1.6cqw, 22px)" }}>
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


/** 1 — Üç cephe, TEK fikir: Batı asıl tehdit, diğerleri ikincil — tam Türkiye haritası. */
export function ThreeFrontsDiagram() {
  return (
    <AtlasCanvas
      baseMap={BASE_MAPS["turkiye-blank"]}
      title="Üç cephe, tek gerçek: asıl tehdit Batı'dan geliyordu"
      kind="overview"
      legend={[
        { number: 1, label: "Doğu — Ermeni (Kâzım Karabekir)", color: TEACH_WARNING },
        { number: 2, label: "Güney — Fransa (Antep, Maraş, Urfa direnişi)", color: TEACH_SUCCESS },
        { number: 3, label: "Batı — Yunan (asıl cephe, düzenli ordu)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoFlowArrow project={project} from={KARS} to={ANKARA} color={TEACH_WARNING} strokeWidth={2.5} markerId="tar10-arrow-dogu" />
          <GeoFlowArrow project={project} from={GAZIANTEP} to={ANKARA} color={TEACH_SUCCESS} strokeWidth={2.5} markerId="tar10-arrow-guney" />
          <GeoFlowArrow project={project} from={IZMIR} to={ANKARA} color={TEACH_DANGER} strokeWidth={5} markerId="tar10-arrow-bati" />
          <GeoNumberBadge project={project} {...KARS} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...GAZIANTEP} number={2} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...IZMIR} number={3} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Gümrü Antlaşması: TBMM'nin ilk antlaşması (kavramsal, harita değil). */
export function GumruTreatyDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Gümrü Antlaşması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gümrü Antlaşması (3 Aralık 1920)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Doğu Cephesi — Ermenistan</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>TBMM&apos;nin İLK antlaşması</text>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Ermenistan Misak-ı Millî&apos;yi tanıdı</text>
      <text x="130" y="88" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>doğu sınırı güvence altına alındı</text>
    </svg>
  );
}

/** 3 — Gümrü (Doğu/Ermeni) vs Ankara Antlaşması (Güney/Fransa). */
export function GumruVsAnkaraTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Gümrü ve Ankara Antlaşması farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gümrü → DOĞU Cephesi, Ermenistan
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TBMM&apos;nin İLK antlaşması (1920)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Ankara Antlaşması → GÜNEY Cephesi, Fransa
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Fransa çekildi (1921)</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>farklı cephe, farklı taraf devlet</text>
    </svg>
  );
}

/** 4 — TEK fikir: I. İnönü — düzenli ordunun ilk zaferi. */
export function IInonuDiagram() {
  return (
    <HistoricalCampaignMap
      title="Düzenli ordunun ilk zaferi — 6-10 Ocak 1921"
      kind="detail"
      viewWindow={{ x: 430, y: 130, width: 260, height: 240 }}
      pins={[{ ...HIST_INONU, number: 1, color: TEACH_SUCCESS, size: 30 }]}
      legend={[{ number: 1, label: "İnönü — 1921 Anayasası + İstiklal Marşı bu moralle geldi", color: TEACH_SUCCESS }]}
    ></HistoricalCampaignMap>
  );
}

/** 5 — TEK fikir: II. İnönü — aynı yerde ikinci saldırı püskürtüldü. */
export function IIInonuDiagram() {
  return (
    <HistoricalCampaignMap
      title="Aynı yer, ikinci saldırı — Yunan taarruzu püskürtüldü"
      kind="detail"
      viewWindow={{ x: 430, y: 130, width: 260, height: 240 }}
      pins={[{ ...HIST_INONU, number: 2, color: TEACH_WARNING, size: 30 }]}
      legend={[{ number: 2, label: "İnönü — 23 Mart - 1 Nisan 1921, Yunan taarruzu püskürtüldü", color: TEACH_WARNING }]}
    >
      <path d="M 470 350 Q 510 300 545 255" fill="none" stroke={TEACH_WARNING} strokeWidth={4} strokeDasharray="12 8" markerEnd="url(#tar10-inonu2-arrow)" />
      <defs>
        <marker id="tar10-inonu2-arrow" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: TEACH_WARNING }} />
        </marker>
      </defs>
    </HistoricalCampaignMap>
  );
}

/** 6 — I. İnönü vs II. İnönü (kavramsal, harita değil). */
export function IInonuVsIIInonuTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="I. İnönü ve II. İnönü farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          I. İnönü → İLK ZAFER + Anayasa/Marş
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Ocak 1921 — 1921 Anayasası, İstiklal Marşı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. İnönü → Yunan taarruzu PÜSKÜRTÜLDÜ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Mart-Nisan 1921 — yalnızca askerî sonuç</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>anayasa+marş yalnız I. İnönü&apos;ye aittir</text>
    </svg>
  );
}

/** 7 — TEK fikir: Kütahya-Eskişehir sonrası geri çekiliş ve dönüşüm. */
export function KutahyaEskisehirDiscoveryDiagram() {
  return (
    <HistoricalCampaignMap
      title="Geçici yenilgi, kalıcı dönüşüm — ordu Sakarya'nın doğusuna çekildi"
      kind="detail"
      viewWindow={{ x: 400, y: 240, width: 290, height: 220 }}
      pins={[
        { ...HIST_ESKISEHIR, number: 1, color: TEACH_DANGER, size: 28 },
        { ...HIST_KUTAHYA, number: 1, color: TEACH_DANGER, size: 28 },
        { x: 650, y: 302, number: 2, color: TEACH_SUCCESS, size: 28 },
      ]}
      legend={[
        { number: 1, label: "Kütahya-Eskişehir — Temmuz 1921, geçici yenilgi", color: TEACH_DANGER },
        { number: 2, label: "Sakarya'nın doğusu (harita dışı) — Mustafa Kemal Başkomutan oldu", color: TEACH_SUCCESS },
      ]}
    >
      {/* Kritik düzeltme: ok önceden "19 July '21" (Eskişehir tarihi) metninin TAM ÜZERİNDEN
          geçiyordu — kırpma değil ama aynı sonuç (etiket gizleniyordu). Rota metnin altından
          dolanacak şekilde yeniden çizildi. */}
      <path d="M 605 350 Q 635 348 658 312" fill="none" stroke={TEACH_SUCCESS} strokeWidth={4} strokeDasharray="12 8" markerEnd="url(#tar10-ke-arrow)" />
      <defs>
        <marker id="tar10-ke-arrow" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: TEACH_SUCCESS }} />
        </marker>
      </defs>
    </HistoricalCampaignMap>
  );
}

/** 8 — TEK fikir: Sakarya — 1683'ten beri süren geri çekilme burada bitti — Türkiye rölyef haritası, dairesel spotlight. */
export function SakaryaDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="1683'ten beri süren geri çekilme burada SONA ERDİ"
      kind="overview"
      legend={[{ number: 1, label: "Sakarya / Polatlı — 23 Ağustos - 13 Eylül 1921", color: TEACH_PRIMARY }]}
    >
      {(project) => (
        <>
          <MapSpotlight
            project={project}
            maskId="tar10-sakarya-spotlight"
            center={POLATLI}
            radiusPx={110}
            featherPx={55}
            dimOpacity={0.62}
            mapWidth={relief.pixelSize.width}
            mapHeight={relief.pixelSize.height}
          />
          <GeoNumberBadge project={project} {...POLATLI} number={1} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 9 — Sakarya (savunma) vs Büyük Taarruz (kesin/saldırı) — kavramsal, harita değil. */
export function SakaryaVsBuyukTaarruzTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sakarya ve Büyük Taarruz farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Sakarya → son SAVUNMA zaferi
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">geri çekilmeyi durdurdu, saldırıya geçmedi</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Büyük Taarruz → ilk büyük SALDIRI, kesin zafer
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1922 — savaşı bitiren son darbe</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri durdurur, diğeri kesin sonuca ulaştırır</text>
    </svg>
  );
}

/** 10 — TEK fikir: Büyük Taarruz — Afyon'dan İzmir'e kesin ilerleyiş rotası. */
export function BuyukTaarruzDiagram() {
  return (
    <HistoricalCampaignMap
      title="Kesin zafer: Afyon'dan İzmir'e"
      kind="regional"
      viewWindow={{ x: 170, y: 365, width: 530, height: 130 }}
      pins={[
        { ...HIST_AFYON, number: 1, color: TEACH_PRIMARY, size: 30 },
        { ...HIST_DUMLUPINAR, number: 2, color: TEACH_WARNING, size: 30 },
        { ...HIST_IZMIR, number: 3, color: TEACH_SUCCESS, size: 30 },
      ]}
      legend={[
        { number: 1, label: "Afyon — 26 Ağustos 1922, başlangıç", color: TEACH_PRIMARY },
        { number: 2, label: "Dumlupınar — 30 Ağustos, kesin zafer", color: TEACH_WARNING },
        { number: 3, label: "İzmir — 9 Eylül, Yunan ordusu Anadolu'yu terk etti", color: TEACH_SUCCESS },
      ]}
    >
      <path d={`M ${HIST_AFYON.x} ${HIST_AFYON.y} L ${HIST_IZMIR.x} ${HIST_IZMIR.y}`} fill="none" stroke={TEACH_SUCCESS} strokeWidth={5} strokeDasharray="16 9" markerEnd="url(#tar10-bt-arrow)" />
      <defs>
        <marker id="tar10-bt-arrow" markerWidth="12" markerHeight="12" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: TEACH_SUCCESS }} />
        </marker>
      </defs>
    </HistoricalCampaignMap>
  );
}

/** 11 — Mudanya ve Lozan: ateşkesten barışa (kavramsal, harita değil). */
export function MudanyaVeLozanDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Mudanya ve Lozan">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Mudanya Ateşkesi (11 Ekim 1922)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">silahlı çatışma bitti — İstanbul+Trakya savaşsız geri</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Lozan Barış Antlaşması (24 Temmuz 1923)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">savaşı RESMEN bitirdi — kapitülasyonlar kalktı</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Boğazlar, Musul gibi bazı sorunlar sonraya kaldı</text>
    </svg>
  );
}

/** 12 — Mudanya (ateşkes) vs Lozan (barış). */
export function MudanyaVsLozanTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Mudanya ve Lozan farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Mudanya → ATEŞKES (silah bırakışma)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1922 — savaşı geçici olarak durdurur</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Lozan → BARIŞ (resmî antlaşma)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1923 — savaşı hukuken kesin olarak bitirir</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ateşkes ≠ barış — 9 ay arayla</text>
    </svg>
  );
}

/** 13 — Genel muharebe zaman çizelgesi — AtlasTimeline (harita dışı, kronoloji şeridi). */
export function FinalBattleTimelineWorkedDiagram() {
  return (
    <AtlasTimeline
      color={TEACH_PRIMARY}
      items={[
        { number: 1, label: "I. İnönü", date: "Ocak 1921" },
        { number: 2, label: "Kütahya-Eskişehir", date: "Temmuz 1921" },
        { number: 3, label: "Sakarya", date: "Ağu-Eyl 1921" },
        { number: 4, label: "Büyük Taarruz", date: "Ağustos 1922" },
        { number: 5, label: "Mudanya", date: "Ekim 1922" },
        { number: 6, label: "Lozan", date: "Temmuz 1923" },
      ]}
    />
  );
}

/**
 * 0 — SAYFA ÖZETİ (bilinçli istisna): gerçek tarihsel kampanya haritası
 * üzerinde Batı Cephesi'nin dört durağı. Doğu (Kars) ve Güney (Gaziantep)
 * cepheleri "Üç Cephe" bölümünde (1) ayrıca gösterilir.
 */
export function MuharebelerMasterTimelineDiagram() {
  return (
    <HistoricalCampaignMap
      title="Batı Cephesi: İnönü'den İzmir'e — gerçek kampanya haritası üzerinde"
      kind="overview"
      viewWindow={{ x: 120, y: 150, width: 580, height: 370 }}
      pins={[
        { ...HIST_INONU, number: 1, color: TEACH_DANGER, size: 28 },
        { x: 551, y: 311, number: 2, color: TEACH_WARNING, size: 28 },
        { ...HIST_DUMLUPINAR, number: 3, color: TEACH_SUCCESS, size: 28 },
        { ...HIST_IZMIR, number: 4, color: TEACH_SUCCESS, size: 28 },
      ]}
      legend={[
        { number: 1, label: "1921: İnönü — düzenli ordunun ilk zaferleri", color: TEACH_DANGER },
        { number: 2, label: "Tem-Eyl 1921: Kütahya-Eskişehir → Sakarya (harita dışı, doğuda)", color: TEACH_WARNING },
        { number: 3, label: "Ağu 1922: Dumlupınar — kesin zafer", color: TEACH_SUCCESS },
        { number: 4, label: "Eyl 1922: İzmir — Yunan ordusu Anadolu'yu terk etti", color: TEACH_SUCCESS },
      ]}
    >
      <path
        d={`M ${HIST_INONU.x} ${HIST_INONU.y} L 551 311 L ${HIST_DUMLUPINAR.x} ${HIST_DUMLUPINAR.y} L ${HIST_IZMIR.x} ${HIST_IZMIR.y}`}
        fill="none"
        stroke={TEACH_PRIMARY}
        strokeWidth={2.5}
        strokeDasharray="4 7"
        opacity={0.75}
      />
    </HistoricalCampaignMap>
  );
}
