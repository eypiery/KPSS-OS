import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * TAR-09 Kurtuluş Savaşı Hazırlık Dönemi için öğretici şemalar.
 *
 * Kaynak seçimi (pipeline adım 1): Bu konunun coğrafyası TAMAMEN Anadolu
 * (bugünkü Türkiye) içindedir — Samsun, Havza, Amasya, Erzurum, Sivas,
 * İstanbul, Ankara hepsi gerçek ve kesin konumu bilinen şehirlerdir.
 * TAR-10'daki (Kurtuluş Savaşı muharebeleri) gerçek nokta deseniyle aynı
 * mantıkla gerçek Türkiye rölyef haritası (`turkiye-relief`) burada geniş
 * ölçüde kullanıldı. Genel bakış ve final sentezi, neden-sonuç zincirini
 * korumak için zaman çizelgesi olarak kaldı; Havza-Amasya karşılaştırması
 * saf kavramsal (işlev farkı, konum değil) olduğu için değişmedi.
 */

const SAMSUN = { lat: 41.2867, lon: 36.33 };
const HAVZA = { lat: 40.9539, lon: 35.6673 };
const AMASYA = { lat: 40.6499, lon: 35.8353 };
const ERZURUM = { lat: 39.9, lon: 41.27 };
const SIVAS = { lat: 39.7477, lon: 37.0179 };
const ISTANBUL = { lat: 41.0082, lon: 28.9784 };
const ANKARA = { lat: 39.9334, lon: 32.8597 };

/** 1 — Mustafa Kemal'in Samsun'a çıkışı: fiilî başlangıç (gerçek konum). */
export function SamsunLandingDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Millî Mücadele'nin fiilî başlangıcı"
      kind="overview"
      legend={[{ number: 1, label: "Samsun — 19 Mayıs 1919, Mustafa Kemal 9. Ordu Müfettişi", color: TEACH_PRIMARY }]}
    >
      {(project) => <GeoNumberBadge project={project} {...SAMSUN} number={1} color={TEACH_PRIMARY} />}
    </AtlasCanvas>
  );
}

/** 2 — Genelgeler: Havza ve Amasya (gerçek konumlar). */
export function GenelgelerDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İki genelge, iki farklı işlev"
      kind="overview"
      legend={[
        { number: 1, label: "Havza (28 Mayıs 1919) — protesto mitingleri çağrısı", color: TEACH_WARNING },
        { number: 2, label: "Amasya (22 Haziran 1919) — amaç/gerekçe/yöntemin İLK açıklandığı belge", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...HAVZA} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...AMASYA} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Havza vs Amasya Genelgesi. */
export function HavzaVsAmasyaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Havza ve Amasya Genelgesi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Havza → MİTİNG çağrısı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnızca protesto amaçlı, tepki gösterme</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Amasya → AMAÇ-YÖNTEM açıklaması
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Millî Mücadele&apos;nin PROGRAMINI kurar</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri tepki, diğeri stratejik belge</text>
    </svg>
  );
}

/** 4 — Discovery: Erzurum Kongresi neden özel? (gerçek konum). */
export function ErzurumSpecialDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Bir bölgede toplanan kongre, tüm ülkeyi bağlayabilir mi?"
      kind="overview"
      legend={[
        { number: 1, label: "Erzurum (23 Temmuz-7 Ağustos 1919) — BÖLGESEL toplandı", color: TEACH_WARNING },
        { label: "ama ULUSAL kararlar aldı — \"vatan bir bütündür, bölünemez\"", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ERZURUM} number={1} color={TEACH_WARNING} />}
    </AtlasCanvas>
  );
}

/** 5 — Erzurum Kongresi kararları (gerçek konum). */
export function ErzurumDecisionsDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Erzurum Kongresi Kararları"
      kind="overview"
      legend={[
        { number: 1, label: "\"millî sınırlar içinde vatan bölünemez\"", color: TEACH_SUCCESS },
        { label: "manda ve himaye KABUL EDİLEMEZ", color: TEACH_WARNING },
        { label: "Temsil Heyeti oluşturuldu — Mustafa Kemal başkan seçildi", color: TEACH_DANGER },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ERZURUM} number={1} color={TEACH_SUCCESS} />}
    </AtlasCanvas>
  );
}

/** 6 — Sivas Kongresi: ulusal birleşme (gerçek konum). */
export function SivasCongressDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Sivas Kongresi (4-11 Eylül 1919) — ULUSAL kongre"
      kind="overview"
      legend={[
        { number: 1, label: "tüm cemiyetler tek çatıda BİRLEŞTİ — Anadolu ve Rumeli Müdafaa-i Hukuk Cemiyeti", color: TEACH_SUCCESS },
        { label: "manda-himaye KESİN reddedildi", color: TEACH_DANGER },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...SIVAS} number={1} color={TEACH_SUCCESS} />}
    </AtlasCanvas>
  );
}

/** 7 — Erzurum vs Sivas Kongresi (gerçek konumlar). */
export function ErzurumVsSivasTrapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İki kongre, aynı hedef, farklı kapsam"
      kind="overview"
      legend={[
        { number: 1, label: "Erzurum — BÖLGESEL toplanma, Temsil Heyeti kuruldu", color: TEACH_WARNING },
        { number: 2, label: "Sivas — ULUSAL toplanma, Temsil Heyeti TÜM YURDU temsil eder oldu", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...ERZURUM} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...SIVAS} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Misak-ı Millî ve Son Osmanlı Mebusan Meclisi (gerçek konum, İstanbul). */
export function MisakiMilliDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Misak-ı Millî kabul edildi (28 Ocak 1920)"
      kind="overview"
      legend={[{ number: 1, label: "Son Osmanlı Mebusan Meclisi, İstanbul (Ocak 1920)", color: TEACH_PRIMARY }]}
    >
      {(project) => <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_PRIMARY} />}
    </AtlasCanvas>
  );
}

/** 9 — Discovery: Misak-ı Millî'nin sonucu ne oldu? (gerçek konum, İstanbul). */
export function MisakiMilliConsequenceDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Bağımsızlık ilanı İtilaf Devletleri'ni nasıl etkiledi?"
      kind="overview"
      legend={[
        { number: 1, label: "İstanbul'un RESMEN işgali (16 Mart 1920) — meclis kapatıldı", color: TEACH_DANGER },
        { label: "bu da TBMM'nin açılışını HIZLANDIRDI", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 10 — TBMM'nin açılışı (gerçek konum, Ankara). */
export function TBMMOpeningDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title={"“Egemenlik kayıtsız şartsız milletindir” — yeni Türk devletinin temeli"}
      kind="overview"
      legend={[
        { number: 1, label: "TBMM (23 Nisan 1920, Ankara) — Mustafa Kemal başkan", color: TEACH_PRIMARY },
        { label: "karşı ayaklanmalar: Hıyanet-i Vataniye Kanunu + İstiklal Mahkemeleri", color: TEACH_DANGER },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ANKARA} number={1} color={TEACH_PRIMARY} />}
    </AtlasCanvas>
  );
}

/** 11 — Samsun (19 Mayıs) vs TBMM (23 Nisan) — gerçek konumlar. */
export function SamsunVsTBMMTrapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="11 aylık sürecin iki ucu: bir kıyıdan başkente"
      kind="overview"
      legend={[
        { number: 1, label: "Samsun (19 Mayıs 1919) — FİİLÎ BAŞLANGIÇ, henüz meclis yok", color: TEACH_WARNING },
        { number: 2, label: "Ankara (23 Nisan 1920) — TBMM, ulusal egemenlik kurumsallaştı", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...SAMSUN} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...ANKARA} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 12 — Genel hazırlık dönemi zaman çizelgesi. */
export function FinalPreparationTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 125" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel hazırlık dönemi zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Hazırlık Dönemi</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>19 May 1919</text>
        <text x="35" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Samsun</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Tem-Eyl 1919</text>
        <text x="95" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Erzurum/Sivas</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>28 Oca 1920</text>
        <text x="155" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Misak-ı Millî</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>23 Nis 1920</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">TBMM</text>
      </g>
      <text x="130" y="117" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her adım bir öncekinin doğal sonucudur</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): tüm hazırlık dönemi
 * tek bir yatay zaman çizelgesinde. Kullanıcı bölümlere inmeden önce
 * 30 saniyede sürecin TAMAMINI görür — Tarih "kronoloji" dersidir.
 */
export function PreparationMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 38, date: "19 May", label: "Samsun", up: true, color: TEACH_PRIMARY, cause: "teşkilatlanma" },
    { x: 108, date: "28 May", label: "Havza", up: false, color: TEACH_WARNING, cause: "amaç netleşti" },
    { x: 178, date: "22 Haz", label: "Amasya", up: true, color: TEACH_WARNING, cause: "kongre çağrısı" },
    { x: 248, date: "Tem-Ağu", label: "Erzurum", up: false, color: TEACH_SUCCESS, cause: "ulusallaştı" },
    { x: 318, date: "4-11 Eyl", label: "Sivas", up: true, color: TEACH_SUCCESS, cause: "meclise taşındı" },
    { x: 396, date: "28 Oca 20", label: "Misak-ı Millî", up: false, color: TEACH_PRIMARY, cause: "İtilaf tepkisi" },
    { x: 474, date: "16 Mart", label: "İşgal", up: true, color: TEACH_DANGER, cause: "yeni meclis zorunlu" },
    { x: 552, date: "23 Nisan", label: "TBMM", up: false, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 600 148" className="h-auto w-full text-foreground" aria-label="Kurtuluş Savaşı Hazırlık Dönemi genel neden-sonuç zaman çizelgesi">
      <line x1="18" y1="70" x2="582" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[9px] font-semibold tabular-nums" style={{ fill: n.color }}>
            {n.date}
          </text>
          <text x={n.x} y={n.up ? 56 : 117} textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">
            {n.label}
          </text>
          {i < nodes.length - 1 && (
            <>
              <text x={(n.x + nodes[i + 1].x) / 2} y="66" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">
                →
              </text>
              {n.cause && (
                <text
                  x={(n.x + nodes[i + 1].x) / 2}
                  y="78"
                  textAnchor="middle"
                  textLength={62}
                  lengthAdjust="spacingAndGlyphs"
                  className="text-[6px] font-medium italic"
                  style={{ fill: TEACH_DANGER }}
                >
                  → {n.cause}
                </text>
              )}
            </>
          )}
        </g>
      ))}
      <text x="300" y="138" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her ok bir NEDEN taşır: bir genelgeden bir meclise 11 aylık zincir
      </text>
    </svg>
  );
}
