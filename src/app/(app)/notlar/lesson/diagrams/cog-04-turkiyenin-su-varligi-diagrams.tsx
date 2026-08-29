import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge, GeoRegionHighlight, type Projector } from "./atlas";

/**
 * COG-04 Türkiye'nin Su Varlığı — Atlas Teaching System V2 (bkz.
 * docs/architecture/atlas-teaching-system.md §10, §10.5.1, §10.5.2). v1.2'nin
 * elle çizilmiş Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi: Konu tamamen Türkiye'nin kendi akarsu/göl/kıyı coğrafyasıyla
 * ilgili — en uygun gerçek harita, önceki pilotlarda doğrulanmış Türkiye
 * RÖLYEF haritası (`BASE_MAPS["turkiye-relief"]`). Akarsu güzergâhları
 * (Kızılırmak'ın ünlü hilal biçimi, Fırat/Dicle'nin Basra Körfezi'ne akışı)
 * ve Van Gölü konumu GERÇEK coğrafi noktalardır (birkaç gerçek kilit-nokta
 * ile yaklaşık rota — COG-02'deki fay hattı deseninin aynısı); harita
 * yeniden çizilmez, yalnızca üzerine gerçek veri konur.
 *
 * V2 gözden geçirmesinde bulunan ve düzeltilen gerçek tutarsızlık: ders
 * içeriği (content/cog-04-...ts, Bölüm 1) dört havzadan bahsediyordu
 * (Karadeniz, Ege, Akdeniz, MARMARA) ama harita yalnızca üçünü gösteriyordu
 * — Marmara havza bandı eklendi (aşağıda `MARMARA_HAVZA_BAND`).
 *
 * V2 ile eklenen yeni katman: Göl oluşum tipleri (`GolOlusumTuruDiagram`)
 * önceden yalnızca kavramsal/haritasız bir tabloydu — COG-03'teki "akarsu
 * şekilleri" ile aynı boşluk. Beş tipin her biri için tek, gerçek bir
 * temsilci göl/baraj haritaya eklendi (WebSearch ile çapraz kontrol edildi):
 * İznik (tektonik), Meke (volkanik/maar — Karapınar'a ~8 km, COG-03'ün
 * Karapınar noktasına yakın ama bu turda dersler-arası katman paylaşımı
 * yapılmıyor, bkz. not aşağıda), Salda (karstik), Tortum (set), Atatürk
 * Barajı (yapay).
 *
 * Kızılırmak vs Fırat karşılaştırması ve tektonik-volkanik göl karşılaştırması
 * coğrafyaya bağlı olmadığı için yapısal SVG olarak kalır.
 */

/** Kızılırmak'ın gerçek "hilal" güzergâhı — Sivas yakınlarında doğar, İç Anadolu'da geniş bir kavis çizer, Bafra'da Karadeniz'e dökülür. */
const KIZILIRMAK_ROUTE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 39.3, lon: 38.5 }, // doğuş (Sivas civarı)
  { lat: 38.6, lon: 35.5 },
  { lat: 38.7, lon: 34.2 }, // hilalin en batı noktası (Kapadokya civarı)
  { lat: 39.7, lon: 33.6 },
  { lat: 40.8, lon: 34.6 },
  { lat: 41.7, lon: 35.9 }, // Bafra — Karadeniz'e döküm
];

const FIRAT_ROUTE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 39.6, lon: 39.5 }, // doğuş (Erzurum/Elazığ civarı)
  { lat: 38.2, lon: 38.9 },
  { lat: 37.0, lon: 38.3 },
  { lat: 36.7, lon: 38.0 }, // Suriye sınırı
];

const DICLE_ROUTE: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 38.3, lon: 40.0 }, // doğuş (Hazar Gölü/Diyarbakır civarı)
  { lat: 37.5, lon: 41.2 },
  { lat: 37.2, lon: 42.0 }, // Irak sınırı
];

const VAN_GOLU = { lat: 38.6, lon: 43.0 };

/**
 * Karadeniz havza bandı — Bölüm 1 (Havzalar) ile Bölüm 2 (Kızılırmak) arasında
 * paylaşılan ikincil katman kaynağı. Batı sınırı 30.0°D'den başlar (26.0°D
 * değil) — Marmara havza bandıyla görsel çakışmayı (iki bandın üst üste
 * binip renk karışması) önlemek için; Kızılırmak rotası (en batı noktası
 * 34.2°D) bu daraltmadan etkilenmez, hâlâ bandın içinde kalır.
 */
const KARADENIZ_HAVZA_BAND: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.6, lon: 30.0 },
  { lat: 41.6, lon: 42.0 },
  { lat: 40.2, lon: 42.0 },
  { lat: 40.2, lon: 30.0 },
];

/** Marmara havza bandı — Susurluk ve çevresi (Marmara Denizi'ne dökülen sular), gerçek yaklaşık konum; doğu sınırı Karadeniz bandıyla çakışmayacak şekilde 30.0°D'de kesişir. */
const MARMARA_HAVZA_BAND: ReadonlyArray<{ lat: number; lon: number }> = [
  { lat: 41.0, lon: 26.5 },
  { lat: 41.0, lon: 30.0 },
  { lat: 39.8, lon: 30.0 },
  { lat: 39.8, lon: 26.5 },
];

/** Göl oluşum tiplerinin gerçek temsilcileri (WebSearch ile çapraz kontrol edildi, §3 protokolü). */
const IZNIK_GOLU = { lat: 40.45, lon: 29.33 };
const MEKE_GOLU = { lat: 37.67, lon: 33.63 };
const SALDA_GOLU = { lat: 37.55, lon: 29.68 };
const TORTUM_GOLU = { lat: 40.68, lon: 41.55 };
const ATATURK_BARAJI = { lat: 37.48, lon: 38.87 };

/** Gerçek koordinat dizisini haritada bir akarsu rotası olarak çizer. */
function RiverRoute({ project, points, color }: { project: Projector; points: ReadonlyArray<{ lat: number; lon: number }>; color: string }) {
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${project(p.lat, p.lon).x} ${project(p.lat, p.lon).y}`).join(" ");
  return <path d={d} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />;
}

/** 0 — Sayfa geneli: havzalar, Van Gölü, kıyı tipleri tek bakışta. */
export function SuVarligiOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Havza + göl + kıyı tipi haritada birlikte okunur"
      kind="overview"
      legend={[
        { number: 1, label: "Kızılırmak — Karadeniz'e (Türkiye içi en uzun)", color: TEACH_PRIMARY },
        { number: 2, label: "Fırat/Dicle — Basra Körfezi'ne (sınır aşan)", color: TEACH_DANGER },
        { number: 3, label: "Van Gölü (en büyük, kapalı havza)", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <RiverRoute project={project} points={KIZILIRMAK_ROUTE} color={TEACH_PRIMARY} />
          <RiverRoute project={project} points={FIRAT_ROUTE} color={TEACH_DANGER} />
          <RiverRoute project={project} points={DICLE_ROUTE} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...VAN_GOLU} number={3} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/**
 * 1 — Akarsu havzaları haritası — dört havzanın gerçek bölgesel konumu.
 * Editoryal düzeltme: ders içeriği (Bölüm 1 kuralı) dört havzadan bahsediyor
 * (Karadeniz, Ege, Akdeniz, Marmara) — önceden yalnızca üçü haritada vardı,
 * Marmara eksikti. Gerçek hata, düzeltildi.
 */
export function HavzalarMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Akarsu havzaları: döküldüğü denize göre"
      kind="overview"
      legend={[
        { label: "Karadeniz havzası: Kızılırmak, Yeşilırmak, Sakarya", color: TEACH_PRIMARY },
        { label: "Ege havzası: Gediz, Büyük Menderes", color: TEACH_SUCCESS },
        { label: "Akdeniz havzası: Seyhan, Ceyhan", color: TEACH_WARNING },
        { label: "Marmara havzası: Susurluk", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KARADENIZ_HAVZA_BAND} color={TEACH_PRIMARY} opacity={0.28} />
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 39.5, lon: 25.4 },
              { lat: 39.5, lon: 28.5 },
              { lat: 36.5, lon: 28.5 },
              { lat: 36.5, lon: 25.4 },
            ]}
            color={TEACH_SUCCESS}
            opacity={0.28}
          />
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 37.7, lon: 33.0 },
              { lat: 37.7, lon: 38.0 },
              { lat: 36.2, lon: 38.0 },
              { lat: 36.2, lon: 33.0 },
            ]}
            color={TEACH_WARNING}
            opacity={0.28}
          />
          <GeoRegionHighlight project={project} points={MARMARA_HAVZA_BAND} color={TEACH_DANGER} opacity={0.28} />
        </>
      )}
    </AtlasCanvas>
  );
}

/**
 * 2 — Discovery: Kızılırmak, Türkiye içindeki en uzun akarsu — gerçek hilal
 * güzergâhı.
 *
 * Editoryal karar (Atlas V2 ikincil katman kuralı, geri alındı): Bölüm 1'in
 * Karadeniz havza bandı denendi (ekran görüntüsüyle test edildi) ama bant
 * yalnızca kıyı şeridini temsil eden dar bir dikdörtgen — Kızılırmak'ın
 * rotasının büyük kısmı (Sivas/İç Anadolu kesimi) bu bandın enlem aralığının
 * DIŞINDA kalıyor, yalnızca Bafra'ya yakın ucu içeride. Sonuç: "bu ırmak bu
 * havzanın içinde" mesajı net iletilmiyor, kafa karıştırıyor. İkincil katman
 * mesajı güçlendirmediği için EKLENMEDİ — kural #5'in ("güçlendirmiyorsa
 * ekleme") gerektirdiği gibi.
 */
export function KizilirmakDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="~1355 km — Türkiye sınırları içinde doğup içinde dökülen en uzun akarsu"
      kind="overview"
      legend={[{ number: 1, label: "Kızılırmak — Sivas'tan doğar, hilal çizerek Bafra'da Karadeniz'e dökülür", color: TEACH_DANGER }]}
    >
      {(project) => (
        <>
          <RiverRoute project={project} points={KIZILIRMAK_ROUTE} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...KIZILIRMAK_ROUTE[0]} number={1} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Fırat-Dicle: sınır aşan sular, gerçek güzergâh. */
export function FiratDicleMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Fırat ve Dicle: Türkiye'de doğar, Basra Körfezi'ne akar"
      kind="overview"
      legend={[
        { label: "Fırat — Suriye sınırından çıkar", color: TEACH_DANGER },
        { label: "Dicle — Irak sınırından çıkar", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <RiverRoute project={project} points={FIRAT_ROUTE} color={TEACH_DANGER} />
          <RiverRoute project={project} points={DICLE_ROUTE} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Kızılırmak vs Fırat (en uzun tanımı) — kavramsal, harita değil, değişmedi. */
export function KizilirmakVsFiratTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kızılırmak ve Fırat en uzun akarsu farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kızılırmak → Türkiye SINIRLARI İÇİNDE en uzun
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">doğar ve yine Türkiye içinde denize dökülür (~1355 km)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Fırat → TOPLAM uzunlukta daha uzun
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">büyük bölümü sınır dışında (Basra Körfezi&apos;ne akar)</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ölçüt farklı: sınır içi mi, toplam uzunluk mu?</text>
    </svg>
  );
}

/** 5 — Göl oluşum türleri (yapısal, harita değil, değişmedi). */
export function GolOlusumTuruDiagram() {
  const rows: Array<{ name: string; example: string }> = [
    { name: "Tektonik", example: "İznik, Beyşehir, Eğirdir" },
    { name: "Volkanik (krater/kaldera)", example: "Nemrut, Meke" },
    { name: "Karstik", example: "Kestel, Salda" },
    { name: "Set (heyelan/lav/alüvyon)", example: "Tortum, Sera" },
    { name: "Baraj (yapay)", example: "Atatürk, Keban" },
  ];
  return (
    <svg viewBox="0 0 300 165" className="h-auto w-full max-w-sm text-foreground" aria-label="Göl oluşum türleri">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">GÖLLER (oluşumuna göre)</text>
      {rows.map((row, i) => (
        <g key={row.name} className={HOVER_HIGHLIGHT}>
          <rect x="10" y={24 + i * 27} width="280" height="22" rx="3" style={{ fill: TEACH_PRIMARY, fillOpacity: 0.12 }} />
          <text x="20" y={38 + i * 27} className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>{row.name}</text>
          <text x="200" y={38 + i * 27} textAnchor="middle" className="fill-current text-[9px]">{row.example}</text>
        </g>
      ))}
    </svg>
  );
}

/**
 * 5b — Göller haritada: beş oluşum tipinin gerçek temsilcisi, gerçek
 * koordinatta. Bölüm 5'in (Göllerin Oluşum Tipleri) kuralını somutlaştırır —
 * COG-03'teki "akarsu şekilleri" ile aynı gerekçe: önceden yalnızca
 * kavramsal/haritasız kalan bir bilgi kümesi artık mekâna bağlanıyor.
 * İkincil katman EKLENMEDİ (editoryal karar): bu diyagramın mesajı "oluşum
 * tipi çeşitliliği" — bir havza bandı eklemek dikkati yanlış soruya
 * (hangi havza) kaydırır, mesajı güçlendirmez.
 */
export function GollerMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Beş oluşum tipi, beş gerçek göl"
      kind="overview"
      legend={[
        { number: 1, label: "İznik — tektonik (çöküntü)", color: TEACH_PRIMARY },
        { number: 2, label: "Meke (Karapınar) — volkanik (maar)", color: TEACH_DANGER },
        { number: 3, label: "Salda — karstik (erime)", color: TEACH_WARNING },
        { number: 4, label: "Tortum — set (heyelan)", color: TEACH_SUCCESS },
        { number: 5, label: "Atatürk Barajı — yapay (baraj)", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...IZNIK_GOLU} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...MEKE_GOLU} number={2} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...SALDA_GOLU} number={3} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...TORTUM_GOLU} number={4} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...ATATURK_BARAJI} number={5} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Van Gölü'nün üç özelliği, gerçek koordinat. */
export function VanGoluDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="En büyük göl (~3713 km²) + sodalı + kapalı havza"
      kind="overview"
      legend={[{ number: 1, label: "Van Gölü", color: TEACH_DANGER }]}
    >
      {(project) => <GeoNumberBadge project={project} {...VAN_GOLU} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 7 — Kıyı tipleri: enine (Ege) vs boyuna (Akdeniz-Karadeniz), gerçek bölgesel konum. */
export function KiyiTipleriMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Ege: enine kıyı — Akdeniz/Karadeniz: boyuna kıyı"
      kind="overview"
      legend={[
        { label: "Ege — girintili çıkıntılı (dağlar kıyıya dik)", color: TEACH_SUCCESS },
        { label: "Akdeniz/Karadeniz — düz (dağlar kıyıya paralel)", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 39.5, lon: 25.4 },
              { lat: 39.5, lon: 28.0 },
              { lat: 36.5, lon: 28.0 },
              { lat: 36.5, lon: 25.4 },
            ]}
            color={TEACH_SUCCESS}
            opacity={0.32}
          />
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 37.7, lon: 29.0 },
              { lat: 37.7, lon: 38.0 },
              { lat: 36.2, lon: 38.0 },
              { lat: 36.2, lon: 29.0 },
            ]}
            color={TEACH_WARNING}
            opacity={0.32}
          />
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 41.6, lon: 26.0 },
              { lat: 41.6, lon: 42.0 },
              { lat: 40.2, lon: 42.0 },
              { lat: 40.2, lon: 26.0 },
            ]}
            color={TEACH_WARNING}
            opacity={0.32}
          />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Tektonik göl vs volkanik göl (kavramsal, harita değil, değişmedi). */
export function TektonikVsVolkanikGolTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tektonik ve volkanik göl farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Tektonik göl → yer kabuğu ÇÖKÜNTÜSÜ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">İznik, Beyşehir, Eğirdir</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Volkanik göl → krater/kaldera ÇUKURU
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Nemrut, Meke</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ikisi de doğal göl ama çukurun oluşum kaynağı farklı</text>
    </svg>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): havza + göl + kıyı testi. */
export function FinalSuVarligiWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Akarsu + göl + kıyı bilgisi haritada bir arada test edilir"
      kind="overview"
      legend={[
        { number: 1, label: "Kızılırmak (en uzun, Türkiye içi)", color: TEACH_PRIMARY },
        { number: 2, label: "Van Gölü (en büyük)", color: TEACH_DANGER },
        { label: "Ege: enine kıyı", color: TEACH_SUCCESS },
        { label: "Akdeniz/Karadeniz: boyuna kıyı", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 39.5, lon: 25.4 },
              { lat: 39.5, lon: 28.0 },
              { lat: 36.5, lon: 28.0 },
              { lat: 36.5, lon: 25.4 },
            ]}
            color={TEACH_SUCCESS}
            opacity={0.24}
          />
          <RiverRoute project={project} points={KIZILIRMAK_ROUTE} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KIZILIRMAK_ROUTE[0]} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...VAN_GOLU} number={2} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
