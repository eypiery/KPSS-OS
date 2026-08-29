import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge, GeoRegionHighlight, InfoCard, LeaderLine, MapLayerLegend } from "./atlas";
import { TURKEY_BORDER_MAIN, TURKEY_BORDER_THRACE } from "./atlas/turkey-border";

/**
 * Diyagram sınıflandırması (bkz. atlas/diagram-kind.ts): bu dosyadaki
 * diyagramların tamamı "overview" (tüm Türkiye/Dünya/kıta kapsamı) veya
 * "regional" (Marmara, dünya saat bandı gibi anlamlı ama tüm-kapsam olmayan
 * alan) sınıfındadır — hiçbiri sıkı tek-nokta yakın çekimi ("detail") değil,
 * bu yüzden render genişlikleri sınırsızdır (raster olanlar hariç, onlar
 * her zaman doğal çözünürlüğe sabit kalır).
 */

/**
 * EDİTORYAL DÜZELTME (görsel QA turu): Dünya/kıta ölçekli haritalar küçük bir
 * `viewWindow`'a çerçevelendiğinde, SVG `preserveAspectRatio="slice"`
 * davranışı konteynerin gerçek en-boy oranına göre nominal pencereden BİRAZ
 * FAZLA kırpabiliyor — haritanın kenarına yakın konan `InfoCard`'lar bu
 * yüzden alttan kesiliyordu. Çözüm: bu iki diyagramda (Dünya, Kıtalar)
 * açıklama artık haritanın KENDİSİNDE değil, `AtlasCanvas`'ın `legend`
 * şeridinde (harita dışı, düz HTML — kırpmaya tabi değil).
 */

/**
 * COG-01 Türkiye'nin Coğrafi Konumu — Atlas Teaching System pilotu,
 * editoryal kalite geçişi (bkz. docs/architecture/atlas-teaching-system.md).
 * v1.2'nin elle çizilmiş Türkiye anahatı tamamen terk edildi. 8 alt fikir
 * (Dünya, Türkiye, Enlem-Boylam, Boğazlar, Komşular, Yerel Saat, Jeopolitik
 * Konum, Kıtalar) için 6 farklı GERÇEK kaynaktan harita kullanılır:
 *
 * - Dünya / Kıtalar:  STyx (World location map) + CIA World Factbook
 *   (Continents), her ikisi kamu malı — Afro-Avrasya'ya ÇERÇEVELENİR
 *   (Amerika/Pasifik/Antarktika kadraj dışı, ilgisiz boşluk bırakılmaz).
 *   Türkiye her ikisinde de GERÇEK sınır verisiyle (bkz. `turkey-border.ts`,
 *   thematicmapping.org kamu malı World Borders Dataset) doldurularak "ilk
 *   bakışta seçilebilir" hale getirilir — nokta/rozet YETMEZ.
 * - Türkiye (enlem-boylam, orta kuşak, jeopolitik): NordNordWest, mevcut
 *   `BASE_MAPS` kaydı.
 * - Boğazlar: NordNordWest, "Marmara Region location map.svg" — kaynağın
 *   kendisi zaten sıkı çerçeveli, ek kırpma gerekmez.
 * - Komşular: CIA World Factbook, "Map of Turkey (2007).gif" — kendi ülke
 *   etiketlerini taşıyan gerçek atlas haritası.
 * - Yerel Saat: CIA World Factbook, dünya saat dilimleri haritası (Miller
 *   silindirik) — yalnızca boylam ekseni doğrusal olduğundan `BASE_MAPS`
 *   registry'sine alınmadı, Avrupa-Orta Doğu bandına çerçevelenmiş şematik
 *   görsel olarak kullanılır.
 *
 * Aynı Türkiye haritası (blank/rölyef) yalnızca konunun kendi asıl haritası
 * olduğu üç bölümde (enlem-boylam ızgarası, orta kuşak, jeopolitik sentez)
 * tekrar kullanılır — kırpma yoktur, her seferinde TAM ülke gösterilir.
 */

const TURKEY_CENTROID = { lat: 39, lon: 35 };

/** Dünya/kıta ölçekli haritalarda Türkiye'yi GERÇEK sınırıyla doldurup çevresine ince halka ekler — "ilk bakışta seçilir" kuralı. */
function TurkeyFill({ project, color = TEACH_PRIMARY }: { project: (lat: number, lon: number) => { x: number; y: number }; color?: string }) {
  return (
    <>
      <GeoRegionHighlight project={project} points={TURKEY_BORDER_MAIN} color={color} opacity={0.92} />
      <GeoRegionHighlight project={project} points={TURKEY_BORDER_THRACE} color={color} opacity={0.92} />
    </>
  );
}

/** 0 — Sayfa geneli: Dünya haritasında Türkiye'nin konumu, Afro-Avrasya'ya çerçevelenmiş (30 saniyelik özet). */
export function LocationOverviewMapDiagram() {
  const dunya = BASE_MAPS["dunya-blank"];
  return (
    <AtlasCanvas
      baseMap={dunya}
      title="Türkiye: üç kıtanın kavşağında bir konum"
      kind="overview"
      // Kompozisyon kuralı: Türkiye çerçevenin ~%12-18'ini kaplamalı (atlas
      // dengesi — çok küçük "nerede olduğu belirsiz nokta" hissi vermemeli,
      // çok büyük de "zumlanmış" hissi vermemeli). Türkiye genişliği ~43.6
      // birim; 290 birimlik pencerede %15.0 — hedef aralığın ortasında.
      viewWindow={{ x: 333, y: 15, width: 290, height: 196 }}
      pins={[{ ...TURKEY_CENTROID, number: 1, color: TEACH_PRIMARY, size: 30 }]}
      legend={[{ number: 1, label: "Türkiye — 36°-42°K / 26°-45°D, Asya+Avrupa+Afrika kavşağı", color: TEACH_PRIMARY }]}
    >
      {(project) => <TurkeyFill project={project} />}
    </AtlasCanvas>
  );
}

/** 1 — Matematik (mutlak) konum: enlem-boylam ızgarası, gerçek Türkiye haritası üzerinde, atlas lejantıyla. */
export function MatematikKonumMapDiagram() {
  const parallels = [36, 39, 42];
  const meridians = [26, 35, 45];
  return (
    <AtlasCanvas baseMap={BASE_MAPS["turkiye-blank"]} title="36°-42° Kuzey enlemleri, 26°-45° Doğu boylamları" kind="overview">
      {(project) => (
        <>
          {parallels.map((lat) => {
            const a = project(lat, 25.4);
            const b = project(lat, 45.0);
            return <line key={`p${lat}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={TEACH_WARNING} strokeWidth={1.5} strokeDasharray="7 5" opacity={0.85} />;
          })}
          {meridians.map((lon) => {
            const a = project(35.5, lon);
            const b = project(42.5, lon);
            return <line key={`m${lon}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={TEACH_SUCCESS} strokeWidth={1.5} strokeDasharray="7 5" opacity={0.85} />;
          })}
          {/* Editoryal düzeltme: kart sağ üste (Ermenistan/Gürcistan'ın haritada zaten "sınır dışı" gri şeridi) taşındı —
              solda İzmir/Ege kıyı şeridi artık tamamen açık, kart da "gereksiz" boşluğu değerlendiriyor. */}
          <MapLayerLegend
            x={1579.4531 - 290}
            y={40}
            width={250}
            layers={[
              { label: "Enlem (kuzey-güney): 36°-42°K", color: TEACH_WARNING },
              { label: "Boylam (doğu-batı): 26°-45°D", color: TEACH_SUCCESS },
            ]}
          />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Discovery: Orta kuşakta olmak (dört mevsim, güneş açısı) — Türkiye rölyef haritası, tüm ülke vurgulu. */
export function EnlemSonuclariDiscoveryDiagram() {
  return (
    <AtlasCanvas baseMap={BASE_MAPS["turkiye-relief"]} title="Orta kuşakta bir ülke" kind="overview">
      {(project) => (
        <>
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 42.5, lon: 25.4 },
              { lat: 42.5, lon: 45.0 },
              { lat: 35.5, lon: 45.0 },
              { lat: 35.5, lon: 25.4 },
            ]}
            color={TEACH_WARNING}
            opacity={0.24}
          />
          {/* Editoryal düzeltme: kart sağ üste (Ermenistan/Gürcistan gri şeridi) taşındı — solda İzmir/Ege kıyısı açık. */}
          <InfoCard
            x={1579.4531 - 300}
            y={40}
            width={260}
            title="Orta kuşak (ılıman)"
            text="36°-42°K → dört mevsim belirgin yaşanır, güneş ışınları hiçbir zaman tam dik açıyla gelmez."
            color={TEACH_WARNING}
          />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Boylam sonucu: yerel saat farkı — Dünya standart saat dilimleri haritası (CIA, Miller projeksiyon), Avrupa-Orta Doğu bandına çerçevelenmiş. */
export function BoylamSonuclariMapDiagram() {
  const xWest = 1030;
  const xEast = 1125;
  const xGreenwich = 900;
  const xTurkey = 1075;
  // Editoryal düzeltme: önceki pencere (500-1800, %72'si) Brezilya'dan Çin'e
  // kadar alakasız bölge gösteriyordu — Türkiye bandı ekranın ~%10'unda
  // kayboluyordu. Yeni pencere yalnızca Avrupa-Orta Doğu'ya odaklanır;
  // Greenwich + Türkiye bandı artık kompozisyonun büyük kısmını oluşturuyor.
  const winX = 800;
  const winY = 170;
  const winWidth = 480;
  const winHeight = 420;
  return (
    <div
      data-atlas-diagram="true"
      className="w-full overflow-hidden rounded-2xl border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)]"
      style={{ maxWidth: winWidth, marginInline: "auto" }}
    >
      <div className="border-b border-border bg-gradient-to-r from-muted/70 to-muted/40 px-4 py-2.5 text-sm font-semibold tracking-tight text-foreground">
        19° boylam farkı × 4 dakika = 76 dakika yerel saat farkı
      </div>
      <div className="relative bg-card" style={{ aspectRatio: `${winWidth} / ${winHeight}` }}>
        <svg
          viewBox={`${winX} ${winY} ${winWidth} ${winHeight}`}
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
          role="img"
          aria-label="Dünya standart saat dilimleri haritası — Avrupa ve Orta Doğu"
        >
          <image href="/maps/dunya/standard-time-zones-2021.png" x={0} y={0} width={1800} height={970} preserveAspectRatio="none" />
          <rect x={xWest} y={winY} width={xEast - xWest} height={winHeight} style={{ fill: TEACH_PRIMARY, fillOpacity: 0.22 }} stroke={TEACH_PRIMARY} strokeWidth={2.5} />
          <line x1={xGreenwich} y1={winY} x2={xGreenwich} y2={winY + winHeight} stroke={TEACH_DANGER} strokeWidth={3} strokeDasharray="14 10" />
          <circle cx={xTurkey} cy={430} r={11} style={{ fill: TEACH_PRIMARY }} stroke="var(--background)" strokeWidth={2.5} />
          <InfoCard x={xGreenwich + 24} y={winY + 30} width={200} title="0° Greenwich" text="Başlangıç meridyeni." color={TEACH_DANGER} />
          <InfoCard x={winX + 40} y={winY + 290} width={260} title="Türkiye: 26°-45°D" text="19° fark × 4 dk = 76 dakika; doğudaki yer güneşi daha önce görür." color={TEACH_PRIMARY} />
        </svg>
        <span className="absolute right-1.5 bottom-1 rounded bg-background/80 px-1.5 py-0.5 text-[9px] text-muted-foreground">
          © CIA World Factbook, Wikimedia Commons, kamu malı — Miller silindirik projeksiyon
        </span>
      </div>
    </div>
  );
}

/** 4 — Enlem sonuçları vs Boylam sonuçları (kavramsal karşılaştırma, harita değil). */
export function EnlemVsBoylamTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Enlem ve boylam sonuçları farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Enlem → İKLİM/sıcaklık/mevsim
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kuzey-güney yönü, saatle ilgisi yok</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Boylam → YEREL SAAT
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">doğu-batı yönü, iklimle ilgisi yok</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de coğrafi konum ama farklı sonuç üretir</text>
    </svg>
  );
}

/** 5 — Özel (göreceli) konum: 3 kıta kavşağı — Dünya kıta silüetleri haritası, Afro-Avrasya'ya çerçevelenmiş, Türkiye gerçek sınırıyla dolu. */
export function OzelKonumMapDiagram() {
  const kitalar = BASE_MAPS["dunya-continents"];
  return (
    <AtlasCanvas
      baseMap={kitalar}
      title="Asya, Avrupa ve Afrika'nın kavşağında"
      kind="overview"
      // Aynı %15 kompozisyon hedefi (bkz. LocationOverviewMapDiagram notu) —
      // aynı Dünya ölçeğinde Türkiye genişliği (~43.6 birim), aynı pencere.
      viewWindow={{ x: 333, y: 16, width: 290, height: 200 }}
      pins={[{ ...TURKEY_CENTROID, number: 1, color: TEACH_DANGER, size: 30 }]}
      legend={[{ number: 1, label: "Türkiye — Asya+Avrupa+Afrika kavşağı; 3 tarafı deniz (Karadeniz-Ege-Akdeniz)", color: TEACH_DANGER }]}
    >
      {(project) => (
        <>
          <TurkeyFill project={project} color={TEACH_DANGER} />
          <text x={project(30, 75).x} y={project(30, 75).y} textAnchor="middle" className="text-[15px] font-bold" fill="#f5f5f4">ASYA</text>
          <text x={project(45, 10).x} y={project(45, 10).y} textAnchor="middle" className="text-[15px] font-bold" fill="#f5f5f4">AVRUPA</text>
          <text x={project(10, 20).x} y={project(10, 20).y} textAnchor="middle" className="text-[15px] font-bold" fill="#f5f5f4">AFRİKA</text>
        </>
      )}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Boğazların jeopolitik önemi — Marmara Bölgesi haritası (İstanbul + Çanakkale Boğazları), tek akış çizgisiyle. */
export function BogazlarJeopolitikDiscoveryDiagram() {
  const ISTANBUL_BOGAZI = { lat: 41.12, lon: 29.02 };
  const CANAKKALE_BOGAZI = { lat: 40.15, lon: 26.4 };
  return (
    <AtlasCanvas
      baseMap={BASE_MAPS["marmara-blank"]}
      title="Karadeniz'i Akdeniz'e bağlayan tek geçit"
      kind="regional"
      pins={[
        { ...ISTANBUL_BOGAZI, number: 1, color: TEACH_DANGER, size: 32 },
        { ...CANAKKALE_BOGAZI, number: 2, color: TEACH_DANGER, size: 32 },
      ]}
    >
      {(project) => {
        const p1 = project(ISTANBUL_BOGAZI.lat, ISTANBUL_BOGAZI.lon);
        const p2 = project(CANAKKALE_BOGAZI.lat, CANAKKALE_BOGAZI.lon);
        const mx = (p1.x + p2.x) / 2 - 90;
        const my = (p1.y + p2.y) / 2;
        return (
          <>
            <path
              d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
              fill="none"
              stroke={TEACH_DANGER}
              strokeWidth={5}
              strokeDasharray="16 9"
              strokeLinecap="round"
              markerEnd="url(#cog01-bogaz-arrow)"
            />
            <defs>
              <marker id="cog01-bogaz-arrow" markerWidth="12" markerHeight="12" refX="7" refY="3.5" orient="auto">
                <path d="M0,0 L7,3.5 L0,7 Z" style={{ fill: TEACH_DANGER }} />
              </marker>
            </defs>
            {/* Editoryal düzeltme (kart hiyerarşisi): ana mesaj (sentez) artık üstte, en büyük ve
                en önce okunan kart — iki boğaz adı ise numaralı rozetleri zaten taşıdığından
                (bkz. `pins`), burada yalnızca kısa birer ETİKETE indirgendi (metinsiz, küçük),
                böylece "önce hangisini okuyayım" belirsizliği kalkıyor. */}
            <InfoCard
              x={460}
              y={20}
              width={340}
              title="Tek geçit, yüksek değer"
              text="Karadeniz'e kıyısı olan ülkelerin dünyaya açılan tek deniz yolu — enerji ve ticaret taşımacılığında stratejik önem."
              color={TEACH_PRIMARY}
            />
            <LeaderLine project={project} from={ISTANBUL_BOGAZI} to={{ x: 900, y: 40 }} color={TEACH_DANGER} />
            <LeaderLine project={project} from={CANAKKALE_BOGAZI} to={{ x: 60, y: 700 }} color={TEACH_DANGER} />
            <InfoCard x={890} y={20} number={1} width={200} title="İstanbul Boğazı" color={TEACH_DANGER} />
            <InfoCard x={30} y={680} number={2} width={200} title="Çanakkale Boğazı" color={TEACH_DANGER} />
          </>
        );
      }}
    </AtlasCanvas>
  );
}

/**
 * 7 — Komşular: CIA'nın kendi ülke/şehir etiketlerini taşıyan gerçek atlas
 * haritası, yön gruplaması vurgusuyla.
 *
 * Kompozisyon notu: kaynak RASTER (634×324 GIF) olduğu için görsel doğal
 * çözünürlüğün üzerine ASLA büyütülmez (bkz. §5.4) — ama bu, KART'ın da dar
 * kalması gerektiği anlamına gelmez. Geniş atlas sayfasında haritanın
 * solunda kalan boşluk, yön gruplaması metnini SAĞA, ayrı bir panele alarak
 * değerlendirilir — harita hâlâ 1:1 doğal boyutunda, kart konteyneri geniş
 * sayfayı dolduruyor.
 */
export function KomsularMapDiagram() {
  return (
    <div
      data-atlas-diagram="true"
      className="w-full overflow-hidden rounded-2xl border border-border shadow-[0_8px_30px_rgb(0,0,0,0.12)]"
      style={{ containerType: "inline-size" }}
    >
      <div className="border-b border-border bg-gradient-to-r from-muted/70 to-muted/40 px-4 py-2.5 text-sm font-semibold tracking-tight text-foreground">
        8 kara komşusu: batı, doğu ve güney sınırında
      </div>
      <div className="flex flex-col md:flex-row">
        <div className="relative w-full shrink-0 bg-card md:w-[634px] md:max-w-[45%]" style={{ aspectRatio: "634 / 324" }}>
          <svg viewBox="0 0 634 324" preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label="Türkiye ve komşu ülkeler haritası">
            <image href="/maps/turkiye/turkey-neighbours-cia-2007.gif" x={0} y={0} width={634} height={324} preserveAspectRatio="none" />
            <rect x={4} y={4} width={122} height={316} rx={10} style={{ fill: "none" }} stroke={TEACH_WARNING} strokeWidth={3} strokeOpacity={0.75} />
            <rect x={478} y={4} width={152} height={222} rx={10} style={{ fill: "none" }} stroke={TEACH_SUCCESS} strokeWidth={3} strokeOpacity={0.75} />
            <rect x={330} y={232} width={300} height={88} rx={10} style={{ fill: "none" }} stroke={TEACH_DANGER} strokeWidth={3} strokeOpacity={0.75} />
          </svg>
          <span className="absolute right-1.5 bottom-1 rounded bg-background/80 px-1.5 py-0.5 text-[9px] text-muted-foreground">
            © CIA World Factbook, Wikimedia Commons, kamu malı
          </span>
        </div>
        <div className="flex flex-1 flex-col justify-center gap-3 border-t border-border px-6 py-5 md:border-t-0 md:border-l">
          <span className="font-semibold" style={{ color: TEACH_WARNING, fontSize: "clamp(14px, 1.5cqw, 20px)" }}>
            Batı: Yunanistan, Bulgaristan
          </span>
          <span className="font-semibold" style={{ color: TEACH_SUCCESS, fontSize: "clamp(14px, 1.5cqw, 20px)" }}>
            Doğu: Gürcistan, Ermenistan, Azerbaycan (Nahçıvan), İran
          </span>
          <span className="font-semibold" style={{ color: TEACH_DANGER, fontSize: "clamp(14px, 1.5cqw, 20px)" }}>
            Güney: Irak, Suriye
          </span>
        </div>
      </div>
    </div>
  );
}

/** 8 — Kara komşusu vs deniz komşusu (kavramsal karşılaştırma, harita değil). */
export function KaraVsDenizKomsusuTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kara ve deniz komşusu farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Yunanistan → HEM kara HEM deniz komşusu
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Trakya sınırı + Ege kıyıdaşlığı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          İran → YALNIZCA kara komşusu
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">kıyıdaşlık yok</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>bir devlet iki komşuluk türünü birden taşıyabilir</text>
    </svg>
  );
}

/** 9 — Final: Jeopolitik konum sentezi — Türkiye rölyef haritası üzerinde çoklu katman (bilinçli istisna). */
export function FinalLocationMapWorkedDiagram() {
  return (
    <AtlasCanvas baseMap={BASE_MAPS["turkiye-relief"]} title="Konum + boğazlar + komşular = jeopolitik değer" kind="overview">
      {(project) => (
        <>
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 42.5, lon: 25.4 },
              { lat: 42.5, lon: 35.2 },
              { lat: 35.5, lon: 35.2 },
              { lat: 35.5, lon: 25.4 },
            ]}
            color={TEACH_WARNING}
            opacity={0.16}
          />
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 42.5, lon: 35.2 },
              { lat: 42.5, lon: 45.0 },
              { lat: 35.5, lon: 45.0 },
              { lat: 35.5, lon: 35.2 },
            ]}
            color={TEACH_SUCCESS}
            opacity={0.16}
          />
          <GeoNumberBadge project={project} lat={41.12} lon={29.02} number={1} color={TEACH_DANGER} />
          <InfoCard x={40} y={40} number={1} width={250} title="Boğazlar" text="Karadeniz ↔ Akdeniz tek geçidi." color={TEACH_DANGER} />
          <MapLayerLegend
            x={1579.4531 - 320}
            y={40}
            width={280}
            layers={[
              { label: "Batı (26°D) — 4 dk geride", color: TEACH_WARNING },
              { label: "Doğu (45°D) — 4 dk önde", color: TEACH_SUCCESS },
            ]}
          />
        </>
      )}
    </AtlasCanvas>
  );
}
