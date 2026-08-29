import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * TAR-02 İlk Türk-İslam Devletleri için öğretici şemalar.
 *
 * Kaynak seçimi (pipeline adım 1): Bu konunun coğrafyası büyük ölçüde
 * Orta Asya'dadır (Talas — bugünkü Kazakistan/Kırgızistan sınırı, Dandanakan
 * — bugünkü Türkmenistan) ve projede bu bölgeler için yeterli çözünürlükte
 * gerçek bir harita kaynağı YOK; mevcut dünya haritası (`dunya-blank`,
 * 800×400 px) bu ölçekte yakınlaştırıldığında native çözünürlüğün ötesine
 * geçip bulanıklaşır — bu yüzden Talas ve Dandanakan kavramsal SVG olarak
 * kalır (harita zorlanmaz, kaynak kısıtı gerçek bir sınırdır).
 *
 * Malazgirt (1071) İSTİSNADIR: Türkiye sınırları içinde, gerçek ve kesin
 * konumu bilinen (Muş ili) bir savaş alanı — TAR-10'daki (Kurtuluş Savaşı
 * muharebeleri) gerçek pil/nokta deseniyle aynı gerekçeyle, gerçek Türkiye
 * rölyef haritası (`turkiye-relief`) üzerine gerçek koordinatla işlendi.
 */

const MALAZGIRT = { lat: 39.1467, lon: 42.5325 };

/** 1 — Talas Savaşı (751): neden → olay → sonuç zinciri. */
export function TalasCauseEffectDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Talas Savaşı neden sonuç zinciri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="16" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          NEDEN: Karluklar Araplardan yana geçti
        </text>
      </g>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="46" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          OLAY: Talas Savaşı (751)
        </text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Araplar (Abbasi) — Çinliler</text>
      <text x="130" y="70" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <text x="65" y="86" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Orta Asya Çin&apos;e girmedi</text>
      <text x="195" y="86" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>kâğıt İslam dünyasına yayıldı</text>
      <line x1="20" y1="96" x2="240" y2="96" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="114" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          SONUÇ: Türk-İslam yakınlaşması başladı
        </text>
      </g>
    </svg>
  );
}

/** 2 — Karahanlılar: ilk Müslüman Türk devleti. */
export function KarahanlilarFirstMuslimStateDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Karahanlılar ilk Müslüman Türk devleti">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Karahanlılar (840)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İLK Müslüman Türk devleti</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="62" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>Türkçe → resmî dil</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="80" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Kutadgu Bilig</text>
        <text x="195" y="80" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Divan-ı Lugati&apos;t-Türk</text>
      </g>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ilk Türk-İslam eserleri bu dönemde</text>
    </svg>
  );
}

/** 3 — İlk Müslüman topluluk (Karluk) vs ilk Müslüman devlet (Karahanlı). */
export function FirstMuslimCommunityVsStateTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İlk Müslüman topluluk ve devlet farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Karluklar → İLK Müslüman TOPLULUK
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bir devlet değil, bir Türk boyu/topluluğu</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Karahanlılar → İLK Müslüman DEVLET
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">840&apos;ta kurulan örgütlü siyasi yapı</text>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>topluluk-devlet ayrımı: ikisi farklı &quot;ilk&quot;tir</text>
    </svg>
  );
}

/** 4 — Gazneliler: "Sultan" unvanını ilk kullanan. */
export function GazneliSultanFirstDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Gazneli Mahmut sultan unvanını ilk kullanan">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gazneliler
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kuran: Alp Tekin</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Gazneli Mahmut → &quot;SULTAN&quot; unvanını İLK kullanan
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Hindistan&apos;a seferler, İslamiyet&apos;i yaydı</text>
      <text x="130" y="94" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Farsça-Arapça etkisi güçlü</text>
    </svg>
  );
}

/** 5 — Discovery: Büyük Selçuklu nasıl kuruldu (Dandanakan 1040). */
export function BuyukSelcukluFoundingDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Büyük Selçuklu Dandanakan ile kuruluş">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Tuğrul Bey bir devlet kurmak için önce neyi yenmeliydi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Dandanakan Savaşı (1040)
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Tuğrul Bey — Gazneliler&apos;e karşı</text>
      <text x="130" y="64" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="74" x2="240" y2="74" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="92" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Büyük Selçuklu Devleti KURULDU
        </text>
      </g>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Melikşah döneminde en geniş sınırlar</text>
    </svg>
  );
}

/** 6 — Dandanakan (1040) vs Malazgirt (1071): kurar vs açar. */
export function DandanakanVsMalazgirtTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Dandanakan ve Malazgirt farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Dandanakan (1040) → KURAR
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Selçuklu — Gazneliye karşı; devlet doğdu</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Malazgirt (1071) → AÇAR
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alparslan — Bizans&apos;a karşı; Anadolu açıldı</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri devleti kurar, diğeri yeni bir toprağı açar</text>
    </svg>
  );
}

/** 7 — Malazgirt Savaşı: Anadolu'nun kapıları açıldı (gerçek konum, Muş). */
export function MalazgirtCauseEffectDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Malazgirt (1071) — Anadolu'nun kapıları Türklere açıldı"
      kind="overview"
      legend={[
        { number: 1, label: "Alparslan (Selçuklu) — Bizans'ı yendi", color: TEACH_DANGER },
        { label: "Anadolu'nun Türkleşmesi başladı; \"vatan\" oluşu Miryokefalon (1176) ile pekişir", color: TEACH_WARNING },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...MALAZGIRT} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 8 — Nizamülmülk: Nizamiye Medreseleri ve Siyasetname. */
export function NizamulmulkDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Nizamülmülk Nizamiye Medreseleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Nizamülmülk (Selçuklu veziri)
        </text>
      </g>
      <line x1="20" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>Nizamiye Medreseleri</text>
        <text x="195" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Siyasetname</text>
      </g>
      <text x="65" y="66" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">eğitim kurumu</text>
      <text x="195" y="66" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">yazdığı eser</text>
      <text x="130" y="84" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ikisi de AYNI kişiyle ilişkilidir</text>
    </svg>
  );
}

/** 9 — Kutadgu Bilig vs Divan-ı Lugati't-Türk: eser-yazar karışıklığı. */
export function KutadguBiligVsDivanLugatTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kutadgu Bilig ve Divanı Lugatit Türk farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kutadgu Bilig → Yusuf Has Hacip
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk siyasetname türü eser</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Divan-ı Lugati&apos;t-Türk → Kaşgarlı Mahmut
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk Türkçe sözlük/ansiklopedi</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>iki eser, iki yazar — eşleştirme karışır</text>
    </svg>
  );
}

/** 10 — Devlet ve kültür yapısı: Sultan, ikta sistemi, divan teşkilatı, medrese. */
export function StateAndCultureStructureDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Devlet ve kültür yapısı">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">DEVLET VE KÜLTÜR YAPISI</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Sultan</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>ikta sistemi</text>
      </g>
      <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">yönetici unvanı</text>
      <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">toprak/asker düzeni</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="66" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>divan teşkilatı</text>
        <text x="195" y="66" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>medrese</text>
      </g>
      <text x="65" y="78" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">devlet işleri</text>
      <text x="195" y="78" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">eğitim kurumu</text>
      <text x="130" y="92" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>İslami-Türk sentezi</text>
    </svg>
  );
}

/** 11 — Genel eser-yazar-devlet zaman çizelgesi. */
export function FinalWorksTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel eser yazar devlet zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla İlk Türk-İslam Devletleri</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>751</text>
        <text x="35" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Talas</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>840</text>
        <text x="95" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Karahanlı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1040</text>
        <text x="155" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Dandanakan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1071</text>
        <text x="220" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Malazgirt</text>
      </g>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih ayrı bir dönüm noktasıdır</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Talas'tan Malazgirt'e
 * NEDEN-SONUÇ zinciri, tek ekranda. Tarih bir KRONOLOJİ dersidir.
 */
export function TurkIslamMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 45, date: "751", label: "Talas", up: true, color: TEACH_PRIMARY, cause: "Türk-İslam yakınlaştı" },
    { x: 155, date: "840", label: "Karahanlılar", up: false, color: TEACH_SUCCESS, cause: "ilk Müslüman devlet" },
    { x: 280, date: "1040", label: "Dandanakan", up: true, color: TEACH_WARNING, cause: "Selçuklu kuruldu" },
    { x: 400, date: "1071", label: "Malazgirt", up: false, color: TEACH_DANGER, cause: "Anadolu açıldı" },
    { x: 480, date: "1176", label: "Miryokefalon", up: true, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 540 140" className="h-auto w-full text-foreground" aria-label="İlk Türk-İslam Devletleri genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="525" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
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
                  textLength={70}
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
      <text x="270" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her ok bir NEDEN taşır: yakınlaşmadan vatan oluşuna 425 yıllık zincir
      </text>
    </svg>
  );
}
