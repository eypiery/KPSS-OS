import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * TAR-04 Osmanlı Devleti Kuruluş ve Yükselme Dönemi için öğretici şemalar.
 *
 * Kaynak seçimi (pipeline adım 1): Bu konunun coğrafyası Söğüt/Bursa/İznik/
 * İstanbul gibi Anadolu (bugünkü Türkiye) içindeki gerçek yerlerle
 * BAŞLAR, ama yükselme döneminde büyük ölçüde Balkanlar (Kosova, Niğbolu,
 * Varna, Mohaç), İran (Çaldıran) ve Mısır/Suriye'ye (Mercidabık, Ridaniye)
 * taşar. TAR-02'deki Talas/Dandanakan ile aynı kaynak kısıtı burada da
 * geçerlidir: bu bölgeler için projede yeterli çözünürlükte gerçek harita
 * yok, mevcut düşük çözünürlüklü dünya haritasını (`dunya-blank`,
 * 800×400 px) zorlamak kaliteyi düşürür. Bu yüzden yalnızca TÜRKİYE
 * sınırları içindeki (veya kıyısındaki) olaylar — kuruluşun ilk adımları
 * (Söğüt, Bursa, Çimpe Kalesi/Gelibolu, İznik) ve İstanbul'un Fethi —
 * gerçek Türkiye rölyef haritasına işlendi; Kosova/Niğbolu/Varna/Mohaç/
 * Preveze/Çaldıran/Mercidabık/Ridaniye kavramsal SVG olarak kaldı.
 */

const SOGUT = { lat: 39.9986, lon: 30.1747 };
const BURSA = { lat: 40.1826, lon: 29.0665 };
const CIMPE_KALESI = { lat: 40.35, lon: 26.85 };
const IZNIK = { lat: 40.4306, lon: 29.7211 };
const ISTANBUL = { lat: 41.0082, lon: 28.9784 };

/** 1 — Osman Bey ve Orhan Bey: kuruluşun ilk adımları (gerçek konumlar). */
export function FoundingStepsDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Bir beylikten devlete uzanan ilk adımlar"
      kind="overview"
      legend={[
        { number: 1, label: "Söğüt — Osman Bey, kurucu", color: TEACH_PRIMARY },
        { number: 2, label: "Bursa — Orhan Bey, başkent", color: TEACH_SUCCESS },
        { number: 3, label: "Çimpe Kalesi — Rumeli'ye ilk adım", color: TEACH_WARNING },
        { number: 4, label: "İznik — ilk medrese", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...SOGUT} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...BURSA} number={2} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...CIMPE_KALESI} number={3} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...IZNIK} number={4} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — I. Murat: Yeniçeri Ocağı ve I. Kosova (zafer ama şehit oldu). */
export function JanissaryAndKosovoDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Murat Yeniçeri Ocağı ve I. Kosova">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          I. Murat (Hüdavendigâr)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Yeniçeri Ocağı + devşirme sistemi kuruldu</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          I. Kosova Savaşı (1389)
        </text>
      </g>
      <text x="130" y="74" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Sırplara karşı ZAFER</text>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <text x="130" y="102" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>ama I. Murat savaş meydanında ŞEHİT oldu</text>
    </svg>
  );
}

/** 3 — Discovery: Yıldırım Bayezid'in iki kaderi (Niğbolu → Ankara → Fetret). */
export function YildirimTwoFatesDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 115" className="h-auto w-full max-w-sm text-foreground" aria-label="Yıldırım Bayezid iki kaderi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Aynı padişah, iki farklı savaşta ne yaşadı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Niğbolu Zaferi (1396) — Haçlılara karşı
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Ankara Savaşı (1402) — Timur&apos;a YENİLGİ
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <text x="130" y="106" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>Fetret Devri (1402-1413): taht kavgaları</text>
    </svg>
  );
}

/** 4 — Niğbolu (Haçlı zaferi) vs Ankara Savaşı (Timur yenilgisi). */
export function NigboluVsAnkaraTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Niğbolu ve Ankara Savaşı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Niğbolu (1396) → ZAFER
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Haçlılara karşı kazanıldı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Ankara Savaşı (1402) → YENİLGİ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Timur&apos;a karşı kaybedildi</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ikisi de Yıldırım Bayezid dönemine ait, zıt sonuçlu</text>
    </svg>
  );
}

/** 5 — I. Mehmet: Fetret Devrini bitiren "ikinci kurucu". */
export function FetretEndedDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Mehmet Fetret Devrini bitirdi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">Fetret Devri (1402-1413) — taht kavgaları</text>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          I. Mehmet (Çelebi) devleti YENİDEN BİRLEŞTİRDİ
        </text>
      </g>
      <text x="130" y="78" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>bu yüzden &quot;ikinci kurucu&quot; sayılır</text>
    </svg>
  );
}

/** 6 — II. Murat: Varna ve II. Kosova (Balkan üstünlüğü). */
export function IIMuratBalkanDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Murat Varna ve II. Kosova">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          II. Murat
        </text>
      </g>
      <line x1="20" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>Varna (1444)</text>
        <text x="195" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>II. Kosova (1448)</text>
      </g>
      <text x="65" y="66" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Haçlılara karşı</text>
      <text x="195" y="66" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Haçlılara karşı</text>
      <text x="130" y="82" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Balkanlarda Osmanlı üstünlüğü pekişti</text>
    </svg>
  );
}

/** 7 — I. Kosova (1389, I. Murat) vs II. Kosova (1448, II. Murat). */
export function IKosovaVsIIKosovaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="I. Kosova ve II. Kosova farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          I. Kosova (1389) → I. Murat
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">zafer kazanıldı, padişah ŞEHİT oldu</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          II. Kosova (1448) → II. Murat
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Balkan üstünlüğü PEKİŞTİ</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>farklı padişah, farklı tarih — aynı savaş değil</text>
    </svg>
  );
}

/** 8 — Fatih: İstanbul'un Fethi (1453) — çağ dönümü (gerçek konum). */
export function IstanbulConquestCauseEffectDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İstanbul'un Fethi (1453) — Orta Çağ kapandı, Yeni Çağ açıldı"
      kind="overview"
      legend={[
        { number: 1, label: "Fatih Sultan Mehmet (II. Mehmet)", color: TEACH_PRIMARY },
        { label: "Bizans sona erdi; İstanbul başkent oldu", color: TEACH_SUCCESS },
        { label: "Karadeniz ticaret yolları, Kırım'ın alınması da bu döneme ait", color: TEACH_DANGER },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...ISTANBUL} number={1} color={TEACH_PRIMARY} />}
    </AtlasCanvas>
  );
}

/** 9 — Yavuz: doğu seferleri ve halifeliğin geçişi. */
export function YavuzEasternCampaignsDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Yavuz Sultan Selim doğu seferleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">YAVUZ SULTAN SELİM — DOĞU SEFERLERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Çaldıran (1514)</text>
        <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Safevi (İran)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Mercidabık+Ridaniye</text>
        <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Memlûk (1516-17)</text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="76" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="94" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Halifelik Osmanlı&apos;ya geçti (1517)
        </text>
      </g>
      <text x="130" y="106" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">kutsal emanetler İstanbul&apos;a getirildi</text>
    </svg>
  );
}

/** 10 — Halifeliğin geçişi (1517) vs kaldırılması (1924). */
export function CaliphateTransferVsAbolitionTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Halifeliğin geçişi ve kaldırılması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1517 → Halifelik Osmanlı&apos;ya GEÇTİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Yavuz Sultan Selim, Mısır seferiyle — bir KAZANIM</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1924 → Halifelik KALDIRILDI
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TBMM kararıyla — bir İNKILAP</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>dört yüzyıl arayla, tam tersi iki olay</text>
    </svg>
  );
}

/** 11 — Kanuni: en geniş sınırlar (Mohaç, Preveze, kapitülasyon). */
export function KanuniWidestBordersDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Kanuni Sultan Süleyman en geniş sınırlar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kanuni Sultan Süleyman — en uzun saltanat
        </text>
      </g>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="48" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Mohaç (1526)</text>
        <text x="195" y="48" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Preveze (1538)</text>
      </g>
      <text x="65" y="60" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Macaristan</text>
      <text x="195" y="60" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Barbaros — deniz</text>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="88" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>1535: Fransa&apos;ya ilk kapitülasyon</text>
      <text x="130" y="100" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">devlet EN GENİŞ sınırlarına ulaştı</text>
    </svg>
  );
}

/** 12 — İlk kapitülasyon (1535, dostluk) vs kaldırılması (1923, zarar). */
export function CapitulationStartVsEndTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kapitülasyonun başlangıcı ve kaldırılması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1535 → İLK kapitülasyon (Fransa)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Kanuni döneminde SÜRELİ, dostluk amaçlı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1923 → kapitülasyonlar KALDIRILDI
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Lozan&apos;da — SÜREKLİ hâle gelip zarar vermişti</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>dört yüzyıllık başlangıç ve son</text>
    </svg>
  );
}

/** 13 — Genel padişah-olay zaman çizelgesi. */
export function FinalPadishahTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 125" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel padişah olay zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Kuruluş-Yükselme</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1402</text>
        <text x="35" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Ankara/Fetret</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1453</text>
        <text x="95" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">İstanbul Fethi</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1517</text>
        <text x="155" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Halifelik</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1526-38</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Mohaç/Preveze</text>
      </g>
      <text x="130" y="117" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih ayrı bir padişaha ve olaya aittir</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Osman Bey'den
 * Kanuni'ye NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function KurulusYukselmeMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 40, date: "1326", label: "Orhan/Bursa", up: true, color: TEACH_PRIMARY, cause: "Yeniçeri kuruldu" },
    { x: 130, date: "1389", label: "I. Kosova", up: false, color: TEACH_WARNING, cause: "Timur yendi" },
    { x: 220, date: "1402", label: "Ankara/Fetret", up: true, color: TEACH_DANGER, cause: "yeniden birleşti" },
    { x: 320, date: "1453", label: "İstanbul Fethi", up: false, color: TEACH_SUCCESS, cause: "halifelik geçti" },
    { x: 420, date: "1517", label: "Yavuz/Halifelik", up: true, color: TEACH_PRIMARY, cause: "en geniş sınır" },
    { x: 520, date: "1526-38", label: "Kanuni", up: false, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 580 140" className="h-auto w-full text-foreground" aria-label="Osmanlı Kuruluş ve Yükselme genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="565" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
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
                  textLength={60}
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
      <text x="290" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        Söğüt&apos;ten en geniş sınırlara: her padişah bir öncekinin sonucudur
      </text>
    </svg>
  );
}
