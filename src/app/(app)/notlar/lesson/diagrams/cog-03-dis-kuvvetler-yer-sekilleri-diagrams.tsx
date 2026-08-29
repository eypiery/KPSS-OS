import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge, GeoRegionHighlight, type Projector } from "./atlas";
import { DOGU_ANADOLU_PLATO, IC_ANADOLU_PLATO, KUZEY_ANADOLU_BAND, TOROS_BAND } from "./atlas/turkey-mountain-bands";

/**
 * COG-03 Dış Kuvvetler ve Türkiye'nin Yer Şekilleri — Atlas Teaching System V2
 * örneği (bkz. docs/architecture/atlas-teaching-system.md §10). v1.2'nin elle
 * çizilmiş Türkiye anahatı tamamen terk edildi.
 *
 * Kaynak seçimi (pipeline adım 1): Konu Türkiye'nin KENDİ dağları, ovaları,
 * platoları ve karstik bölgeleriyle ilgili — coğrafi kapsam baştan sona
 * Türkiye sınırları içinde ve yükselti/rölyef doğrudan konunun parçası
 * (dağ sıraları, yükselti artışı). En uygun gerçek harita, COG-01/COG-02'de
 * zaten doğrulanmış NordNordWest Türkiye RÖLYEF haritası
 * (`BASE_MAPS["turkiye-relief"]`) — yeni kaynak aramaya gerek yok.
 *
 * Dağ sırası/plato/karst bölgeleri gerçek coğrafi konumlarına göre (Kuzey
 * Anadolu Dağları = Karadeniz kıyı şeridi, Toros Dağları = Akdeniz kıyı
 * şeridi, İç/Doğu Anadolu platoları = orta-doğu Anadolu) yaklaşık dikdörtgen
 * bantlarla `GeoRegionHighlight` ile işaretlenir — COG-01/COG-02'deki
 * "gerçek koordinatla bölge vurgusu" deseninin aynısı, harita yeniden
 * çizilmez. Bu bantlar artık `atlas/turkey-mountain-bands.ts`'te paylaşılan
 * bir katman (V2 §10, tier 2) — ileride başka bir konu aynı bantları
 * yeniden yaklaşık olarak hesaplamak zorunda kalmaz. Ağrı Dağı gerçek
 * koordinatında (39.7°K, 44.3°D) işaretlenir.
 *
 * V2 ile eklenen dört yeni katman — kullanıcının orijinal örneğinde ("aynı
 * atlas üzerinde akarsu aşındırması, biriktirmesi, rüzgâr, buzul, peribacaları")
 * istenen ama önceden yalnızca kavramsal/haritasız kalan olgular, her biri
 * gerçek, doğrulanmış bir Türkiye konumuna bağlanır (WebSearch ile
 * çapraz kontrol edildi, uydurma koordinat yok):
 * - Akarsu aşındırma/biriktirme: Köprülü Kanyon (Manavgat/Antalya-Isparta,
 *   Toroslar'ın gerçek bir kanyon vadisi) + Çukurova (Adana, Seyhan-Ceyhan
 *   deltası) — aynı akarsu sürecinin iki ucu, tek diyagramda.
 * - Rüzgâr şekilleri: Karapınar (Konya) — Türkiye'nin en bilinen rüzgâr
 *   erozyonu/kumul sahası (MTA/OGM kaynaklarıyla doğrulandı).
 * - Buzul şekilleri: Kaçkar Dağları (3932 m) — Türkiye'de güncel
 *   buzullaşmanın görüldüğü ender yerlerden biri, sirk gölleriyle.
 * - Peribacaları: Ürgüp-Göreme (Kapadokya) — iç kuvvet (volkanik tüf) + dış
 *   kuvvet (aşındırma) sentezinin tek noktada somutlaştığı, dosyanın kendi
 *   karst-vs-volkanik trap diyagramında zaten sözle anılan örnek.
 *
 * Dış kuvvet türleri, delta-iç ova ayrımı, erozyon ve karst-volkanik
 * karşılaştırması coğrafyaya bağlı olmadığı için yapısal SVG olarak kalır.
 */

const AGRI_DAGI = { lat: 39.7, lon: 44.3 };
const KOPRULU_KANYON = { lat: 37.17, lon: 31.19 };
const CUKUROVA_DELTA = { lat: 36.9, lon: 35.3 };
const KARAPINAR_KUMUL = { lat: 37.72, lon: 33.55 };
const KACKAR_BUZUL = { lat: 40.83, lon: 41.17 };
const URGUP_PERIBACALARI = { lat: 38.63, lon: 34.91 };

/** Ağrı Dağı — üçgen zirve rozeti (COG-02'deki VolcanoMarker ile aynı görsel dil). */
function PeakMarker({ project, lat, lon, color }: { project: Projector; lat: number; lon: number; color: string }) {
  const { x, y } = project(lat, lon);
  return (
    <g style={{ filter: "drop-shadow(0 2px 3px rgb(0 0 0 / 0.4))" }}>
      <path d={`M ${x} ${y - 15} L ${x + 13} ${y + 11} L ${x - 13} ${y + 11} Z`} style={{ fill: color }} stroke="var(--background)" strokeWidth={1.5} />
    </g>
  );
}

/** 0 — Sayfa geneli: dağlar, plato, karst tek bakışta. */
export function DisKuvvetlerOverviewMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Dağlar kıyıya paralel, platolar içeride, yükselti batıdan doğuya artar"
      kind="overview"
      legend={[
        { label: "Kuzey Anadolu Dağları (Karadeniz)", color: TEACH_PRIMARY },
        { label: "Toros Dağları (Akdeniz, karstik)", color: TEACH_WARNING },
        { label: "İç/Doğu Anadolu platoları", color: TEACH_SUCCESS },
        { label: "Ağrı Dağı — 5137 m (en yüksek)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KUZEY_ANADOLU_BAND} color={TEACH_PRIMARY} opacity={0.28} />
          <GeoRegionHighlight project={project} points={TOROS_BAND} color={TEACH_WARNING} opacity={0.28} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_SUCCESS} opacity={0.22} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_SUCCESS} opacity={0.22} />
          <PeakMarker project={project} {...AGRI_DAGI} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 1 — Dış kuvvetlerin 5 türü (yapısal, harita değil — değişmedi). */
export function DisKuvvetlerTuruDiagram() {
  const rows: Array<{ name: string; effect: string }> = [
    { name: "Akarsu (en etkili)", effect: "vadi, delta, menderes" },
    { name: "Rüzgâr", effect: "kumul" },
    { name: "Buzul", effect: "sirk gölü, buzul vadisi" },
    { name: "Dalga", effect: "kıyı oku, lagün" },
    { name: "Karst (yer altı suyu)", effect: "mağara, obruk, dolin, polye" },
  ];
  return (
    <svg viewBox="0 0 300 165" className="h-auto w-full max-w-sm text-foreground" aria-label="Dış kuvvetlerin beş türü">
      <text x="150" y="14" textAnchor="middle" className="fill-current text-xs font-medium">DIŞ KUVVETLER (güneş/atmosfer kaynaklı, YIKICI)</text>
      {rows.map((row, i) => (
        <g key={row.name} className={HOVER_HIGHLIGHT}>
          <rect x="10" y={24 + i * 27} width="280" height="22" rx="3" style={{ fill: TEACH_WARNING, fillOpacity: 0.12 }} />
          <text x="20" y={38 + i * 27} className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>{row.name}</text>
          <text x="180" y={38 + i * 27} className="fill-current text-[10px]">{row.effect}</text>
        </g>
      ))}
    </svg>
  );
}

/** 2 — Discovery: Akarsular en etkili dış kuvvet (kavramsal, harita değil — değişmedi). */
export function AkarsularDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Akarsuların etkisi keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Türkiye&apos;de en yaygın dış kuvvet hangisi olabilir?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Akarsular → en etkili dış kuvvet
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          vadi, delta, birikinti ovası, menderes
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Türkiye&apos;de her yerde etkili, sürekli çalışan bir kuvvet</text>
    </svg>
  );
}

/** 2b — Akarsu şekilleri: aynı sürecin iki ucu — Köprülü Kanyon (aşındırma) ve Çukurova (biriktirme), gerçek koordinatta. */
export function AkarsuSekilleriMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Akarsu yukarı çığırda aşındırır, aşağı çığırda biriktirir"
      kind="overview"
      legend={[
        { number: 1, label: "Köprülü Kanyon (Toroslar) — aşındırma: dar-derin kanyon vadisi", color: TEACH_DANGER },
        { number: 2, label: "Çukurova (Adana) — biriktirme: delta ovası", color: TEACH_PRIMARY },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...KOPRULU_KANYON} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...CUKUROVA_DELTA} number={2} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 3 — Türkiye'nin dağları haritası — gerçek koordinatta iki dağ bandı + Ağrı zirvesi. */
export function DaglarMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Dağlar kıyıya paralel: Karadeniz'de Kuzey Anadolu, Akdeniz'de Toroslar"
      kind="overview"
      legend={[
        { label: "Kuzey Anadolu Dağları", color: TEACH_PRIMARY },
        { label: "Toros Dağları", color: TEACH_WARNING },
        { label: "Ağrı Dağı — 5137 m (en yüksek)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KUZEY_ANADOLU_BAND} color={TEACH_PRIMARY} opacity={0.32} />
          <GeoRegionHighlight project={project} points={TOROS_BAND} color={TEACH_WARNING} opacity={0.32} />
          <PeakMarker project={project} {...AGRI_DAGI} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Delta ovası vs iç ova (kavramsal, harita değil — değişmedi). */
export function DeltaVsIcOvaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Delta ovası ve iç ova farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Delta ovası → KIYIDA, akarsu ağzında
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Çukurova, Bafra, Çarşamba</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          İç ova → KARADA, kıyıdan uzak
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Konya Ovası</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de düz ama konumu farklı</text>
    </svg>
  );
}

/** 5 — Yükselti ve platolar haritası — İç/Doğu Anadolu platoları gerçek koordinatta. */
export function YukseltiPlatoMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Yükselti batıdan doğuya artar"
      kind="overview"
      legend={[
        { label: "İç Anadolu platosu", color: TEACH_WARNING },
        { label: "Doğu Anadolu platosu (daha yüksek)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.28} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_DANGER} opacity={0.28} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 6 — Discovery: Karstik şekiller nerede oluşur? Toroslar gerçek koordinatta. */
export function KarstDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Yer altı suyu kalkeri eritir → mağara, obruk, dolin, polye"
      kind="overview"
      legend={[{ label: "Toroslar — kalker (kireçtaşı) alanı", color: TEACH_WARNING }]}
    >
      {(project) => <GeoRegionHighlight project={project} points={TOROS_BAND} color={TEACH_WARNING} opacity={0.34} />}
    </AtlasCanvas>
  );
}

/**
 * 6b — Rüzgâr şekilleri: yalnızca kurak, bitki örtüsü zayıf iç kesimde —
 * Karapınar (Konya), gerçek koordinatta. Editoryal karar (Atlas V2 ikincil
 * katman kuralı): Karapınar, Bölüm 6'da (Platolar ve Yükselti) tanıtılan
 * İç Anadolu platosu bandının İÇİNDE — bu bant burada ÇOK DÜŞÜK opaklıkla
 * (0.1) arka plana eklenir çünkü "rüzgâr neden burada etkili" sorusunun
 * cevabını (geniş, düz plato) güçlendirir. Rozet TAŞINMAZ, yalnızca bant.
 */
export function RuzgarSekilleriMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Rüzgâr yalnızca kurak, çıplak iç kesimde iz bırakır"
      kind="overview"
      legend={[{ number: 1, label: "Karapınar (Konya) — kumul: Türkiye'nin en bilinen rüzgâr erozyonu sahası", color: TEACH_WARNING }]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.1} />
          <GeoNumberBadge project={project} {...KARAPINAR_KUMUL} number={1} color={TEACH_WARNING} />
        </>
      )}
    </AtlasCanvas>
  );
}

/**
 * 6c — Discovery: Buzul şekilleri neden yalnızca en yüksek zirvelerde?
 * Kaçkar Dağları, gerçek koordinatta. Editoryal karar (Atlas V2 ikincil
 * katman kuralı): Kaçkar, Bölüm 4'te (Türkiye'nin Dağları) tanıtılan
 * Kuzey Anadolu Dağları bandının İÇİNDE — bu bant burada çok düşük
 * opaklıkla (0.1) arka plana eklenir, "bu dağ sırasının en yüksek
 * kesiminde buzul var" mesajını güçlendirir.
 */
export function BuzulSekilleriMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Yalnızca kar sınırının üzerindeki en yüksek zirvelerde: buzul"
      kind="overview"
      legend={[{ label: "Kaçkar Dağları (3932 m) — sirk gölü, Türkiye'de güncel buzullaşmanın ender görüldüğü yer", color: TEACH_PRIMARY }]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KUZEY_ANADOLU_BAND} color={TEACH_PRIMARY} opacity={0.1} />
          <PeakMarker project={project} {...KACKAR_BUZUL} color={TEACH_PRIMARY} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 7 — Erozyon: nedenler ve önlemler (yapısal, harita değil — değişmedi). */
export function ErozyonNedenOnlemDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="Erozyon nedenleri ve önlemleri">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs font-medium">EROZYON (toprak aşınması)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[11px] font-semibold" style={{ fill: TEACH_DANGER }}>NEDENLER</text>
        <text x="65" y="50" textAnchor="middle" className="fill-current text-[9px]">eğim</text>
        <text x="65" y="64" textAnchor="middle" className="fill-current text-[9px]">aşırı otlatma</text>
        <text x="65" y="78" textAnchor="middle" className="fill-current text-[9px]">yanlış tarım</text>
        <text x="65" y="92" textAnchor="middle" className="fill-current text-[9px]">bitki tahribi</text>
      </g>
      <line x1="130" y1="24" x2="130" y2="100" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[11px] font-semibold" style={{ fill: TEACH_SUCCESS }}>ÖNLEMLER</text>
        <text x="195" y="50" textAnchor="middle" className="fill-current text-[9px]">ağaçlandırma</text>
        <text x="195" y="64" textAnchor="middle" className="fill-current text-[9px]">teraslama</text>
        <text x="195" y="78" textAnchor="middle" className="fill-current text-[9px]">nöbetleşe ekim</text>
      </g>
      <text x="130" y="118" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Türkiye&apos;nin ciddi bir çevre sorunudur</text>
    </svg>
  );
}

/** 8 — Karstik şekil vs volkanik şekil (kavramsal, harita değil — değişmedi). */
export function KarstVsVolkanikTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Karstik ve volkanik şekil farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Karstik şekil → kalkerde ERİME (dış kuvvet)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">mağara, obruk, dolin, polye</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Volkanik şekil → magma kaynaklı (iç kuvvet)
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-[10px] text-muted-foreground">Ağrı, Erciyes, Nemrut</text>
      <text x="130" y="93" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri dış kuvvet erimesi, diğeri iç kuvvet magma kökenli</text>
    </svg>
  );
}

/**
 * 8b — Discovery: iç ve dış kuvvet AYNI yerde bir araya gelebilir mi?
 * Peribacaları (Kapadokya), gerçek koordinatta. Editoryal karar (Atlas V2
 * ikincil katman kuralı): Kapadokya, Bölüm 6'da tanıtılan İç Anadolu
 * platosu bandının İÇİNDE — bant burada çok düşük opaklıkla (0.1) arka
 * plana eklenir, "bu platonun içinde" mekânsal bağlamını güçlendirir.
 */
export function PeribacalariMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Kapadokya: volkanik tüf (iç kuvvet) + aşındırma (dış kuvvet) bir arada"
      kind="overview"
      legend={[{ number: 1, label: "Ürgüp-Göreme — peribacaları: önce volkanik tüf, sonra su/rüzgâr aşındırması", color: TEACH_DANGER }]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_WARNING} opacity={0.1} />
          <GeoNumberBadge project={project} {...URGUP_PERIBACALARI} number={1} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 9 — Final (sentez, bilinçli çoklu katman istisnası): dağlar + platolar + karst + Ağrı + peribacaları bir arada. */
export function FinalYerSekilleriWorkedMapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Dağ-kıyı paralelliği + plato-iç kesim + karst-Toroslar + iç/dış kuvvet sentezi bir arada"
      kind="overview"
      legend={[
        { label: "Kuzey Anadolu Dağları", color: TEACH_PRIMARY },
        { label: "Toroslar (karstik)", color: TEACH_WARNING },
        { label: "İç/Doğu Anadolu platoları", color: TEACH_SUCCESS },
        { label: "Ağrı Dağı — 5137 m", color: TEACH_DANGER },
        { number: 1, label: "Kapadokya — iç+dış kuvvet sentezi (peribacaları)", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoRegionHighlight project={project} points={KUZEY_ANADOLU_BAND} color={TEACH_PRIMARY} opacity={0.26} />
          <GeoRegionHighlight project={project} points={TOROS_BAND} color={TEACH_WARNING} opacity={0.26} />
          <GeoRegionHighlight project={project} points={IC_ANADOLU_PLATO} color={TEACH_SUCCESS} opacity={0.2} />
          <GeoRegionHighlight project={project} points={DOGU_ANADOLU_PLATO} color={TEACH_SUCCESS} opacity={0.2} />
          <PeakMarker project={project} {...AGRI_DAGI} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...URGUP_PERIBACALARI} number={1} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}
