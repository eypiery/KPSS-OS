import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";
import { AtlasCanvas, BASE_MAPS, GeoNumberBadge } from "./atlas";

/**
 * TAR-03 Türkiye Selçuklu Devleti ve Beylikler için öğretici şemalar.
 *
 * Kaynak seçimi (pipeline adım 1): Bu konu, TAR-02'nin aksine, neredeyse
 * tamamen Anadolu (bugünkü Türkiye) sınırları içinde geçiyor — Malazgirt,
 * Miryokefalon, İznik, Konya, Sinop, Antalya, Kösedağ ve beylik merkezleri
 * hepsi gerçek ve kesin konumu bilinen yerlerdir. Bu yüzden gerçek Türkiye
 * rölyef haritası (`turkiye-relief`) — TAR-10'daki gerçek muharebe noktası
 * deseniyle aynı mantıkla — burada geniş ölçüde kullanılabilir. Kronolojik
 * "neden-sonuç zinciri" değerini koruyan sayfa iskeleti (genel bakış) ve
 * final sentezi zaman çizelgesi olarak kalır; salt kavramsal karşılaştırma
 * (tuzak) diyagramları da konuma bağlı olmadığı için değişmedi.
 */

const MALAZGIRT = { lat: 39.1467, lon: 42.5325 };
const MIRYOKEFALON = { lat: 38.24, lon: 29.75 };
const IZNIK = { lat: 40.4306, lon: 29.7211 };
const KONYA = { lat: 37.8746, lon: 32.4932 };
const SINOP = { lat: 42.0231, lon: 35.1531 };
const ANTALYA = { lat: 36.8841, lon: 30.7056 };
const KOSEDAG = { lat: 40.1667, lon: 37.75 };
const KARAMAN = { lat: 37.1759, lon: 33.2287 };
const KUTAHYA = { lat: 39.4242, lon: 29.9833 };
const AYDIN = { lat: 37.856, lon: 27.8416 };
const SOGUT = { lat: 39.9986, lon: 30.1747 };

/** 1 — Anadolu'nun Türkleşmesi: iki aşamalı gerçek konum haritası. */
export function TurklesmeTwoStagesDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Anadolu'nun Türkleşmesi iki aşamada gerçekleşti"
      kind="overview"
      legend={[
        { number: 1, label: "Malazgirt (1071) — kapı AÇILDI", color: TEACH_WARNING },
        { number: 2, label: "Miryokefalon (1176) — yurt KESİNLEŞTİ", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...MALAZGIRT} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...MIRYOKEFALON} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 2 — Malazgirt (açar) vs Miryokefalon (kesinleştirir). */
export function MalazgirtVsMiryokefalonTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Malazgirt ve Miryokefalon farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Malazgirt (1071) → AÇAR
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Alparslan — Bizans; Türkleşme BAŞLAR</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Miryokefalon (1176) → KESİNLEŞTİRİR
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">II. Kılıç Arslan — Bizans; kesin Türk yurdu</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri başlangıç, diğeri kesinleşme aşamasıdır</text>
    </svg>
  );
}

/** 3 — Türkiye Selçuklu Devleti: kuruluş ve başkent değişimi (gerçek konum). */
export function TurkiyeSelcukluFoundingDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Süleyman Şah kurdu; başkent İznik'ten Konya'ya taşındı"
      kind="overview"
      legend={[
        { number: 1, label: "İznik — ilk başkent", color: TEACH_WARNING },
        { number: 2, label: "Konya — sonraki başkent, I. Alâeddin Keykubad'ın en parlak dönemi", color: TEACH_SUCCESS },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...IZNIK} number={1} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...KONYA} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 4 — Ekonomi ve ticaret: Sinop-Antalya limanları (gerçek konum) + kervan sigortası. */
export function TradeAndEconomyDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="İki kıyı, iki liman: Karadeniz'den Akdeniz'e ilk deniz ticareti"
      kind="overview"
      legend={[
        { number: 1, label: "Sinop — Karadeniz limanı", color: TEACH_PRIMARY },
        { number: 2, label: "Antalya — Akdeniz limanı", color: TEACH_SUCCESS },
        { label: "kervan sigortası: tüccar zararını devlet karşılar", color: TEACH_WARNING },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...SINOP} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...ANTALYA} number={2} color={TEACH_SUCCESS} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 5 — Discovery: Kösedağ Savaşı'nın sonucu ne oldu? (gerçek konum, Sivas civarı). */
export function KosedagDiscoveryDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Güçlü Selçuklu, Moğollara yenilince ne oldu?"
      kind="overview"
      legend={[
        { number: 1, label: "Kösedağ Savaşı (1243) — Moğollar (İlhanlı) Selçuklu'yu yendi", color: TEACH_DANGER },
        { label: "sonuç: Moğol egemenliği + yeni beylikler dönemi", color: TEACH_WARNING },
      ]}
    >
      {(project) => <GeoNumberBadge project={project} {...KOSEDAG} number={1} color={TEACH_DANGER} />}
    </AtlasCanvas>
  );
}

/** 6 — Kösedağ (Moğol, yıkım) vs Malazgirt (Bizans, açılış). */
export function KosedagVsMalazgirtTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kösedağ ve Malazgirt farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Malazgirt (1071) → Bizans&apos;a karşı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Anadolu&apos;yu AÇAN zafer</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Kösedağ (1243) → Moğollara karşı
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Selçuklu&apos;yu DAĞITAN yenilgi</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>biri açılış zaferi, diğeri dağılma yenilgisidir</text>
    </svg>
  );
}

/** 7 — Anadolu Beylikleri (II. Beylikler Dönemi) — dört beyliğin gerçek merkezi. */
export function AnatolianBeyliksDiagram() {
  const relief = BASE_MAPS["turkiye-relief"];
  return (
    <AtlasCanvas
      baseMap={relief}
      title="Kösedağ sonrası — II. Beylikler Dönemi"
      kind="overview"
      legend={[
        { number: 1, label: "Söğüt — Osmanlı (zamanla devlet oldu)", color: TEACH_PRIMARY },
        { number: 2, label: "Karaman — Karamanoğulları", color: TEACH_SUCCESS },
        { number: 3, label: "Kütahya — Germiyanoğulları", color: TEACH_WARNING },
        { number: 4, label: "Aydın — Aydınoğulları", color: TEACH_DANGER },
      ]}
    >
      {(project) => (
        <>
          <GeoNumberBadge project={project} {...SOGUT} number={1} color={TEACH_PRIMARY} />
          <GeoNumberBadge project={project} {...KARAMAN} number={2} color={TEACH_SUCCESS} />
          <GeoNumberBadge project={project} {...KUTAHYA} number={3} color={TEACH_WARNING} />
          <GeoNumberBadge project={project} {...AYDIN} number={4} color={TEACH_DANGER} />
        </>
      )}
    </AtlasCanvas>
  );
}

/** 8 — Karamanoğlu Türkçe kararı vs Karahanlı Türkçe kullanımı. */
export function KaramanogluTurkishTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Karamanoğlu ve Karahanlı Türkçe farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Karahanlılar (840) → Türkçeyi resmî dil YAPTI
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilk Müslüman Türk devleti döneminde</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Karamanoğlu Mehmet Bey (1277) → Türkçeyi resmî DİL İLAN ETTİ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Anadolu Beylikleri döneminde, ayrı bir kararla</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>farklı dönem, farklı devlet — aynı olay değil</text>
    </svg>
  );
}

/** 9 — Genel kronoloji testi: Malazgirt'ten Karamanoğlu'na. */
export function FinalChronologyWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel kronoloji zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Anadolu&apos;nun Türkleşmesi</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1071</text>
        <text x="35" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Malazgirt</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1176</text>
        <text x="95" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Miryokefalon</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1243</text>
        <text x="155" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Kösedağ</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1277</text>
        <text x="220" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Karamanoğlu</text>
      </g>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih farklı bir dönüm noktasıdır</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Malazgirt'ten
 * Karamanoğlu'na NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function SelcukluBeyliklerMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 50, date: "1071", label: "Malazgirt", up: true, color: TEACH_PRIMARY, cause: "kapı açıldı" },
    { x: 170, date: "1176", label: "Miryokefalon", up: false, color: TEACH_SUCCESS, cause: "yurt kesinleşti" },
    { x: 300, date: "1243", label: "Kösedağ", up: true, color: TEACH_DANGER, cause: "Selçuklu dağıldı" },
    { x: 430, date: "1277", label: "Karamanoğlu", up: false, color: TEACH_WARNING },
  ];
  return (
    <svg viewBox="0 0 480 140" className="h-auto w-full text-foreground" aria-label="Türkiye Selçuklu ve Beylikler genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="465" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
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
      <text x="240" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        açılıştan dağılmaya: her savaş farklı bir aşamanın nedenidir
      </text>
    </svg>
  );
}
