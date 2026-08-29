import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * TAR-08 XX. Yüzyıl Başında Osmanlı için öğretici şemalar.
 *
 * Kaynak seçimi (pipeline adım 1): Bu dönemin coğrafyası Kuzey Afrika
 * (Trablusgarp), Balkanlar, Kafkasya, Kanal/Filistin/Irak/Hicaz gibi
 * geniş bir alana yayılır — bunların çoğu Türkiye sınırları dışındadır ve
 * TAR-02/04/06'daki aynı kaynak kısıtı (düşük çözünürlüklü dünya haritası)
 * burada da geçerlidir. Ancak dört olay gerçek ve kesin konumu bilinen,
 * Türkiye sınırları içindeki yerlerdir: Edirne (Balkan Savaşları), Çanakkale/
 * Anafartalar, İzmir'in işgali ve Samsun'a çıkış — bunlar gerçek Türkiye
 * rölyef haritasına (`turkiye-relief`) işlendi, TAR-04'teki İstanbul
 * deseniyle aynı mantıkla. Kafkas/Kanal/Irak/Filistin/Trablusgarp gibi
 * çok-bölgeli veya tamamen yurt dışı cepheler kavramsal SVG olarak kaldı.
 */

const EDIRNE = { lat: 41.677, lon: 26.555 };
const ANAFARTALAR = { lat: 40.317, lon: 26.35 };
const IZMIR = { lat: 38.4192, lon: 27.1287 };
const SAMSUN = { lat: 41.2867, lon: 36.33 };

/** 1 — Trablusgarp Savaşı: Kuzey Afrika'nın kaybı. */
export function TrablusgarpDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Trablusgarp Savaşı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Trablusgarp Savaşı (1911-1912)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İtalya&apos;ya karşı</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Kuzey Afrika&apos;daki SON toprak kaybedildi</text>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Mustafa Kemal: Derne-Tobruk&apos;ta görev aldı</text>
      <line x1="20" y1="82" x2="240" y2="82" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Balkan Savaşı çıkınca Uşi Antlaşması ile acele bitirildi</text>
    </svg>
  );
}

/** 2 — Discovery: Balkan Savaşları'nın iki aşaması (gerçek konum, Edirne). */
export function BalkanWarsDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Edirne bir savaşta kaybedilip, sonrakinde nasıl geri alındı?"
      kind="overview"
      legend={[
        { number: 1, label: "Edirne — I. Balkan'da kaybedildi, II. Balkan'da geri alındı", color: TEACH_DANGER },
        { label: "I. Balkan: Yunanistan+Bulgaristan+Sırbistan+Karadağ karşısında YENİLDİ", color: TEACH_WARNING },
        { label: "II. Balkan: Balkanlılar kendi arasında — Osmanlı Edirne'yi GERİ ALDI", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...EDIRNE} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 3 — I. Balkan vs II. Balkan Savaşı. */
export function IBalkanVsIIBalkanTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Balkan ve II. Balkan Savaşı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          I. Balkan → Osmanlı vs Balkan devletleri
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Osmanlı yenildi, Edirne KAYBEDİLDİ</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. Balkan → Balkanlılar kendi ARASINDA
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Osmanlı Edirne&apos;yi GERİ ALDI</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>aynı şehir (Edirne), zıt sonuç</text>
    </svg>
  );
}

/** 4 — I. Dünya Savaşı'na giriş: Osmanlı-Almanya ittifakı. */
export function WWIEntryDiagram() {
  return (
    <svg viewBox="0 0 260 85" className="h-auto w-full max-w-sm text-foreground" aria-label="Osmanlı Almanya ittifakı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Osmanlı, ALMANYA&apos;nın yanında savaşa girdi
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İttifak Devletleri (1914-1918)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="66" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>bu tercih savaşın sonunu belirledi</text>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">İttifak Devletleri savaşı kaybetti</text>
    </svg>
  );
}

/** 5 — Cephe türleri: taarruz, savunma, yardım. */
export function FrontTypesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Osmanlı cephe türleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">OSMANLI CEPHELERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_DANGER }}>TAARRUZ</text>
        <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Kafkas, Kanal</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_SUCCESS }}>SAVUNMA</text>
        <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Çanakkale, Irak, Filistin</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="76" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>YARDIM: Galiçya, Makedonya, Romanya</text>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">müttefiklere destek amaçlı</text>
    </svg>
  );
}

/** 6 — Taarruz vs savunma cephesi karışıklığı. */
export function TaarruzVsSavunmaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Taarruz ve savunma cephe farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Kafkas + Kanal → TAARRUZ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Osmanlı SALDIRIYOR (Rus, İngiliz/Mısır)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Çanakkale + Irak → SAVUNMA
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Osmanlı KENDİ topraklarını KORUYOR</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>yön (saldırı/koruma) cephe türünü belirler</text>
    </svg>
  );
}

/** 7 — Çanakkale Cephesi: büyük zafer ve Mustafa Kemal (gerçek konum, Anafartalar). */
export function CanakkaleVictoryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Çanakkale geçilmez — İtilaf donanmasına karşı büyük zafer"
      kind="overview"
      legend={[
        { number: 1, label: "Anafartalar — Mustafa Kemal burada öne çıktı", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ANAFARTALAR} number={1} color={TEACH_SUCCESS} />}
    </AtlasCanvas>
  );
}

/** 8 — Mondros Ateşkes Antlaşması. */
export function MondrosDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Mondros Ateşkes Antlaşması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Mondros Ateşkes Antlaşması
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">30 Ekim 1918</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ordular terhis</text>
      <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>boğazlar açıldı</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="88" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>
        7. madde: İtilaf istediği yeri işgal edebilir
      </text>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Osmanlı fiilen teslim oldu — işgallere zemin</text>
    </svg>
  );
}

/** 9 — Mondros vs Sevr. */
export function MondrosVsSevrTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Mondros ve Sevr farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Mondros (1918) → ATEŞKES
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">savaşı durdurur, teslimi belgeler</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Sevr (1920) → BARIŞ (paylaşım) TASARISI
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">topraklar kalıcı olarak paylaşılıyor</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ikisi ayrı belge — 2 yıl arayla</text>
    </svg>
  );
}

/** 10 — Discovery: İzmir'in işgali Millî Mücadele'nin kıvılcımı mı? (gerçek konum). */
export function IzmirOccupationDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Mondros'un 7. maddesi ilk kez nerede uygulandı?"
      kind="overview"
      legend={[
        { number: 1, label: "İzmir'in İşgali (15 Mayıs 1919) — Yunanistan tarafından", color: TEACH_DANGER },
        { label: "Millî Mücadele'nin KIVILCIMI — halk tepkisi ilk kez burada örgütlendi", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...IZMIR} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 11 — Cemiyetler: Millî (yararlı) vs Zararlı. */
export function SocietiesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Millî ve zararlı cemiyetler">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">CEMİYETLER</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Millî (Yararlı) Cemiyetler
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Redd-i İlhak, Müdafaa-i Hukuk — bölgesel direniş</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Zararlı Cemiyetler
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Mavri Mira, Pontus (azınlık) + İngiliz Muhipleri (karşıt)</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>amaç: direniş mi, bölünme mi?</text>
    </svg>
  );
}

/** 12 — İzmir işgali (15 Mayıs) vs Samsun'a çıkış (19 Mayıs) — gerçek konumlar. */
export function IzmirVsSamsunTrapDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Aynı hafta, iki farklı şehir, iki farklı anlam"
      kind="overview"
      legend={[
        { number: 1, label: "İzmir (15 Mayıs 1919) — İŞGAL, Millî Mücadele'nin kıvılcımı", color: TEACH_DANGER },
        { number: 2, label: "Samsun (19 Mayıs 1919) — Millî Mücadele'nin örgütlü başlangıcı", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...IZMIR} number={1} color={TEACH_DANGER} />
          <GeoNumberBadge project={project} {...SAMSUN} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 13 — Genel savaş zaman çizelgesi. */
export function FinalWarTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 125" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel savaş zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla XX. yy başında Osmanlı</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1911-13</text>
        <text x="35" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Trablusgarp/Balkan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1914-18</text>
        <text x="95" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">I. Dünya Savaşı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>30 Ekim 1918</text>
        <text x="155" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Mondros</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>15 May 1919</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">İzmir işgali</text>
      </g>
      <text x="130" y="117" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih Millî Mücadele&apos;ye bir adım daha yaklaştırır</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Trablusgarp'tan
 * İzmir'in işgaline NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function YuzyilBasindaMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 35, date: "1911-12", label: "Trablusgarp", up: true, color: TEACH_DANGER, cause: "Balkan tehlikesi" },
    { x: 130, date: "1912-13", label: "Balkan Savaşları", up: false, color: TEACH_WARNING, cause: "Almanya'ya yanaşma" },
    { x: 240, date: "1914-18", label: "I. Dünya Savaşı", up: true, color: TEACH_DANGER, cause: "savaş kaybedildi" },
    { x: 350, date: "30 Eki 1918", label: "Mondros", up: false, color: TEACH_DANGER, cause: "7. madde işgale açtı" },
    { x: 460, date: "15 May 1919", label: "İzmir İşgali", up: true, color: TEACH_DANGER, cause: "halk tepkisi" },
    { x: 550, date: "19 May 1919", label: "Samsun", up: false, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 600 140" className="h-auto w-full text-foreground" aria-label="XX. Yüzyıl Başında Osmanlı genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="585" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[8px] font-semibold tabular-nums" style={{ fill: n.color }}>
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
      <text x="300" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her savaş bir öncekinin yarasından doğar, sonunda kıvılcım çakar
      </text>
    </svg>
  );
}
