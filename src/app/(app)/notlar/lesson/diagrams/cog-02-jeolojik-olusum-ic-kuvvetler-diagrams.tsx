import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, DAF_LINE, GeoNumberBadge, GeoRegionHighlight, KAF_LINE, type Projector } from "./atlas";

/**
 * COG-02 Türkiye'nin Jeolojik Oluşumu ve İç Kuvvetler — Atlas Teaching
 * System V2 (bkz. docs/architecture/atlas-teaching-system.md §10, §10.5.1,
 * §10.5.2). MapLibre GL JS motoru (v3.2) tamamen terk edildi; hiçbir harita
 * motoru yok.
 *
 * Kaynak seçimi: Konu tamamen Türkiye'nin KENDİ jeolojisi ile ilgili (fay
 * hatları, volkanik dağlar, kıvrım kuşağı) — coğrafi kapsam baştan sona
 * Türkiye sınırları içinde. Bu yüzden en uygun gerçek harita, COG-01
 * pilotunda zaten doğrulanmış NordNordWest Türkiye RÖLYEF haritası
 * (`BASE_MAPS["turkiye-relief"]`). Marmara bölgesine özel yakınlaşan tek
 * diyagram (KAF Neden Aktif) için COG-01'de zaten doğrulanmış Marmara
 * Bölgesi haritası (`BASE_MAPS["marmara-blank"]`) kullanılıyor.
 *
 * V2 gözden geçirmesinde bulunan ve yapılan değişiklikler:
 * - KAF_LINE/DAF_LINE artık `atlas/turkey-fault-lines.ts`'te paylaşılan
 *   katman — önceden bu veri hem burada hem COG-13'te ayrı ayrı tanımlıydı
 *   (COG-13'ün kendi yorumu bunu zaten işaretliyordu). Görsel değişiklik
 *   yok, yalnızca kod organizasyonu.
 * - Genel Bakış (Bölüm 0), önceden yalnızca fay hatlarını gösteriyordu —
 *   Bölüm 5 (Fay Hatları) ile neredeyse birebir aynıydı, dersin ikinci
 *   büyük konusunu (volkanizma) hiç özetlemiyordu. Ağrı Dağı (en bilinen
 *   volkanik zirve) eklendi — COG-04'ün Genel Bakış'ının "dersin tüm ana
 *   konularını önceden özetleme" rolüyle tutarlı hale getirmek için.
 * - Epirojenez, dört iç kuvvet türünden tek kavramsal/haritasız kalanıydı
 *   (COG-03'teki "akarsu şekilleri" ile aynı tür boşluk). Gerçek bir
 *   temsilci eklendi: İstanbul Boğazı/Haliç — epirojenik çökme ile sular
 *   altında kalmış eski akarsu vadisi (ria kıyı tipi), Türk lise coğrafya
 *   müfredatının standart epirojenez örneği (WebSearch ile doğrulandı;
 *   ilk sürümdeki Trabzon örneği Golden Reference incelemesinde akademik
 *   kaynakla tam örtüşmediği için bu örnekle değiştirildi).
 *
 * İç kuvvet türleri, iç-dış kuvvet ayrımı, orojenez-epirojenez (kavramsal
 * karşılaştırma kısmı) ve volkanik-kıvrım dağ karşılaştırmaları coğrafyaya
 * bağlı olmadığı için yapısal SVG olarak kalır.
 */

/**
 * İstanbul Boğazı/Haliç — eski bir akarsu vadisinin epirojenik ÇÖKME ile
 * deniz suları altında kalması (RIA kıyı tipi), gerçek koordinat (WebSearch
 * ile doğrulandı: Sarayburnu ~41.02°K, 28.98°D).
 *
 * Editoryal revizyon notu: Bu nokta önceden Trabzon'daki kıyı taraçalarıydı
 * (Anadolu'nun YÜKSELMESİNE kanıt). Golden Reference incelemesinde bulundu:
 * akademik kaynaklar Trabzon'un yükselmesini yerel "Trabzon Fault Zone"
 * kontrollü tektonik harekete bağlıyor — dersin epirojenez tanımıyla
 * ("fay/kıvrım DIŞI, geniş ölçekli") tam örtüştüğü doğrulanamadı, ve
 * Trabzon'un standart bir KPSS/lise örneği olduğu da doğrulanamadı. İstanbul
 * Boğazı/Haliç'in RIA kıyı tipi oluşumu ise Türk lise coğrafya müfredatının
 * doğrudan ve tekrarlanan biçimde "epirojenik çökme" ile açıkladığı, tek bir
 * fay hattına atfedilmeyen standart bir örnektir — ayrıca Bölüm 8'in kendi
 * transgresyon örneğiyle (deniz ilerlemesi → epirojenez) doğrudan örtüşür.
 */
const BOGAZ_HALIC = { lat: 41.02, lon: 28.98 };

const VOLCANOES: ReadonlyArray<{ lat: number; lon: number; name: string }> = [
  { lon: 44.3, lat: 39.7, name: "Ağrı" },
  { lon: 42.82, lat: 38.93, name: "Süphan" },
  { lon: 42.23, lat: 38.65, name: "Nemrut" },
  { lon: 35.45, lat: 38.52, name: "Erciyes" },
  { lon: 34.17, lat: 38.09, name: "Hasan Dağı" },
];

/** Gerçek koordinat dizisini haritada bir hat (fay) olarak çizer — düz SVG path, GeoFlowArrow'un çok-noktalı hali. */
function FaultLine({ project, points, color }: { project: Projector; points: ReadonlyArray<{ lat: number; lon: number }>; color: string }) {
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${project(p.lat, p.lon).x} ${project(p.lat, p.lon).y}`).join(" ");
  return <path d={d} fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />;
}

/** Volkan zirvesi rozeti — küçük üçgen (koni) + opsiyonel numara, gerçek koordinatta. Numara verilmezse (Genel Bakış'taki tekil kullanım gibi) sade bir zirve işareti kalır. */
function VolcanoMarker({ project, lat, lon, number, color }: { project: Projector; lat: number; lon: number; number?: number; color: string }) {
  const { x, y } = project(lat, lon);
  return (
    <g style={{ filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.4))" }}>
      <path d={`M ${x} ${y - 14} L ${x + 12} ${y + 10} L ${x - 12} ${y + 10} Z`} style={{ fill: color }} stroke="var(--background)" strokeWidth={1.5} />
      {number !== undefined && (
        <text x={x} y={y + 9} textAnchor="middle" className="text-[10px] font-bold" style={{ fill: "var(--background)" }}>
          {number}
        </text>
      )}
    </g>
  );
}

/**
 * 0 — Sayfa özeti: Türkiye genç ve hareketli bir kuşakta.
 *
 * Editoryal düzeltme (V2 gözden geçirmesi): önceden yalnızca fay hatlarını
 * gösteriyordu — Bölüm 5 (Fay Hatları) ile neredeyse birebir aynıydı ve
 * dersin ikinci büyük konusu olan volkanizmayı hiç özetlemiyordu. Ağrı Dağı
 * (en bilinen volkanik zirve, ders boyunca zaten referans noktası) eklendi
 * — Genel Bakış artık dersin İKİ ana konusunu (fay + volkanizma) birlikte
 * özetliyor; Bölüm 3'ün kendi 5 volkanlık "yeni bilgi"si spoiler edilmeden.
 */
export function IcKuvvetlerOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Türkiye, dünyanın en hareketli jeolojik kuşaklarından birinde"
      kind="overview"
      legend={[
        { number: 1, label: "KAF — Kuzey Anadolu Fayı (en aktif)", color: TEACH_DANGER },
        { number: 2, label: "DAF — Doğu Anadolu Fayı", color: TEACH_WARNING },
        { label: "Ağrı Dağı — volkanik zirve", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_WARNING} />
          <VolcanoMarker project={project} lat={VOLCANOES[0].lat} lon={VOLCANOES[0].lon} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — İç kuvvetlerin 4 türü (yapısal, coğrafyaya bağlı değil — harita değil, değişmedi). */
export function IcKuvvetlerTuruDiagram() {
  const rows: Array<{ name: string; effect: string }> = [
    { name: "Orojenez", effect: "dağ oluşumu (kıvrım/kırık)" },
    { name: "Epirojenez", effect: "kıta yükselme/alçalma" },
    { name: "Volkanizma", effect: "volkanik dağ/arazi" },
    { name: "Deprem", effect: "ani kırılma/enerji" },
  ];
  return (
    <svg viewBox="0 0 300 140" className="h-auto w-full max-w-sm text-foreground" aria-label="İç kuvvetlerin dört türü">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">İÇ KUVVETLER (magma kaynaklı, YAPICI)</text>
      {rows.map((row, i) => (
        <g key={row.name} className={HOVER_HIGHLIGHT}>
          <rect x="10" y={24 + i * 27} width="280" height="22" rx="3" style={{ fill: TEACH_PRIMARY, fillOpacity: 0.12 }} />
          <text x="20" y={38 + i * 27} className="text-[11px] font-semibold" style={{ fill: TEACH_PRIMARY }}>{row.name}</text>
          <text x="150" y={38 + i * 27} className="fill-current text-[10px]">{row.effect}</text>
        </g>
      ))}
    </svg>
  );
}

/** 2 — TEK fikir: Türkiye'nin dağlık oluşunun nedeni — Alp-Himalaya kuşağı (tüm ülke vurgulu). */
export function AlpHimalayaMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas baseMap={relief} title="Neden bu kadar dağlık? Tek bir kuşağın sonucu" kind="overview">
      {(project) => (
        <GeoRegionHighlight
          project={project}
          points={[
            { lat: 42.5, lon: 25.4 },
            { lat: 42.5, lon: 45.0 },
            { lat: 35.5, lon: 45.0 },
            { lat: 35.5, lon: 25.4 },
          ]}
          color={TEACH_DANGER}
          opacity={0.3}
        />
      )}
    </AtlasCanvas>
  );
}

/** 3 — TEK fikir: 5 volkanik zirvenin konumu, gerçek koordinatta. */
export function VolkanikDaglarMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="5 volkanik zirve, tek bakışta"
      kind="overview"
      legend={VOLCANOES.map((v, i) => ({ number: i + 1, label: v.name, color: TEACH_PRIMARY }))}
    >
      {(project) => (
        <>
          {VOLCANOES.map((v, i) => (
            <VolcanoMarker key={v.name} project={project} lat={v.lat} lon={v.lon} number={i + 1} color={TEACH_PRIMARY} />
          ))}
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Volkanik dağ vs kıvrım dağ (kavramsal, harita değil — değişmedi). */
export function VolkanikVsKivrimTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Volkanik dağ ve kıvrım dağ farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Volkanik dağ → magma yüzeye çıkar
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Ağrı, Erciyes, Nemrut, Süphan, Hasan Dağı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Kıvrım dağ → tabakalar sıkışıp kıvrılır
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Toroslar, Kuzey Anadolu Dağları</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de dağ ama oluşum kaynağı farklı</text>
    </svg>
  );
}

/** 5 — TEK fikir: Türkiye'nin iki büyük fay hattı (KAF + DAF), gerçek koordinatta. */
export function FayHattilariMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Türkiye'nin iki büyük fay hattı"
      kind="overview"
      legend={[
        { number: 1, label: "KAF — Marmara → Erzincan → Karlıova (en aktif)", color: TEACH_DANGER },
        { number: 2, label: "DAF — Karlıova → Elazığ → Maraş", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/**
 * 6 — TEK fikir: KAF neden en aktif? Marmara'nın yoğun nüfusu + fayın tam üzerinde olması.
 *
 * Editoryal düzeltme (ekran görüntüsüyle bulundu): KAF'ın Marmara'daki gerçek
 * koordinatlarının ikincisi (31.6°D) Marmara Bölgesi haritasının doğu
 * sınırının (31.33°D) DIŞINDA kalıyor — hat çerçeve dışına taşıp neredeyse
 * görünmez oluyordu. Çözüm: hat UYDURULMADI, tam bu gerçek verinin haritanın
 * sınırını kestiği noktaya kadar enterpole edildi (gerçek doğrunun bir
 * parçası, yeni veri değil); ayrıca pencere fayın gerçekte bulunduğu doğu
 * kesime (İzmit körfezi) çerçevelendi ki hat anlamlı bir büyüklükte görünsün.
 */
export function KafEnAktifDiscoveryDiagram() {
  const marmara = BASE_MAPS["marmara-blank"];
  const kafInMarmara: ReadonlyArray<{ lat: number; lon: number }> = [
    { lat: 40.77, lon: 29.92 },
    { lat: 40.736, lon: 31.33 }, // KAF_LINE[1]'in (31.6°D) harita sınırıyla (31.33°D) kesiştiği enterpole nokta.
  ];
  return (
    <AtlasCanvas
      baseMap={marmara}
      title="Marmara neden risk altında? Yoğun nüfus + en aktif fay kesişimi"
      kind="regional"
      viewWindow={{ x: 600, y: 250, width: 600, height: 280 }}
      legend={[{ label: "KAF, İzmit körfezinden geçerek Marmara'nın en yoğun nüfuslu bölgesini kesiyor", color: TEACH_DANGER }]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight
            project={project}
            points={[
              { lat: 42.5, lon: 25.4 },
              { lat: 42.5, lon: 31.33 },
              { lat: 38.85, lon: 31.33 },
              { lat: 38.85, lon: 25.4 },
            ]}
            color={TEACH_DANGER}
            opacity={0.16}
          />
          <FaultLine project={project} points={kafInMarmara} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 7 — İç kuvvet vs dış kuvvet (kavramsal, harita değil — değişmedi). */
export function IcVsDisKuvvetTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İç ve dış kuvvet farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          İç kuvvet → YAPICI (yükseltir/oluşturur)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">orojenez, epirojenez, volkanizma, deprem</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Dış kuvvet → YIKICI (aşındırır)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">akarsu, rüzgar, buzul, dalga aşındırması</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Kapadokya: volkanik (iç) + aşınma (dış) bir arada</text>
    </svg>
  );
}

/** 8 — Orojenez vs epirojenez (kavramsal, harita değil — değişmedi). */
export function OrojenezVsEpirojenezTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Orojenez ve epirojenez farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Orojenez → DAĞ oluşumu
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">tabakaların kıvrılması/kırılması, dar alan</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Epirojenez → KITA yükselme/alçalma
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">geniş alan, deniz ilerleme/gerileme</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de iç kuvvet ama etki alanı farklı</text>
    </svg>
  );
}

/**
 * 8b — Discovery: Epirojenez haritada — eski bir akarsu vadisi neden deniz
 * altında? Dört iç kuvvet türünden (orojenez, epirojenez, volkanizma,
 * deprem) önceden yalnızca epirojenez kavramsal/haritasız kalıyordu; diğer
 * üçü zaten somut harita örneklerine sahipti (dağlar, volkanlar, fay
 * hatları). İkincil katman EKLENMEDİ (editoryal karar): KAF hattı coğrafi
 * olarak yakın ama farklı bir iç kuvvet türünü (ani kırılma) temsil ediyor —
 * aynı haritada göstermek "orojenez/epirojenez farklı ölçekli" ayrımını
 * (Bölüm 8) bulanıklaştırır, güçlendirmez.
 */
export function EpirojenezMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Eski bir akarsu vadisi batıyor: İstanbul Boğazı ve Haliç"
      kind="overview"
      legend={[{ number: 1, label: "İstanbul Boğazı/Haliç — epirojenik çökme ile sular altında kalmış eski akarsu vadisi (ria kıyı tipi)", color: TEACH_SUCCESS }]}
    >
      {(project) => <GeoNumberBadge project={project} {...BOGAZ_HALIC} number={1} color={TEACH_SUCCESS} />}
    </AtlasCanvas>
  );
}

/** 9 — Sentez (bilinçli çoklu katman istisnası): fay hatları + volkanik dağlar = yüksek deprem riski. */
export function FinalDepremKusagiWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Genç kuşak + fay hatları + volkanizma = yüksek deprem riski"
      kind="overview"
      legend={[
        { number: 1, label: "KAF/DAF fay hatları", color: TEACH_DANGER },
        { number: 2, label: "Volkanik zirveler (Ağrı, Süphan, Nemrut)", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <FaultLine project={project} points={KAF_LINE} color={TEACH_DANGER} />
          <FaultLine project={project} points={DAF_LINE} color={TEACH_WARNING} />
          {VOLCANOES.slice(0, 3).map((v, i) => (
            <VolcanoMarker key={v.name} project={project} lat={v.lat} lon={v.lon} number={i + 1} color={TEACH_PRIMARY} />
          ))}
        </>
      )}
    </AtlasCanvas>
  );
}
