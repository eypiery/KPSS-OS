import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-01 İslamiyet Öncesi Türk Tarihi için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Asya Hun Devleti: ilk teşkilatlı Türk devleti + Mete Han'ın onluk ordu sistemi. */
export function AsyaHunFirstStateDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Asya Hun Devleti ilk teşkilatlı Türk devleti">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Asya (Büyük) Hun Devleti
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İLK teşkilatlı Türk devleti</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Mete Han → onluk sistem
        </text>
      </g>
      <text x="65" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">10&apos;lu</text>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">100&apos;lü</text>
      <text x="195" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">1000&apos;li</text>
      <text x="130" y="98" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        ilk düzenli Türk ordusu
      </text>
    </svg>
  );
}

/** 2 — Kavimler Göçü: neden → olay → sonuç zinciri (375). */
export function KavimlerGocuCauseEffectDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Kavimler Göçü neden sonuç zinciri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="16" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          NEDEN: Avrupa (Batı) Hun baskısı
        </text>
      </g>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="46" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          OLAY: Kavimler Göçü (375)
        </text>
      </g>
      <text x="130" y="60" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <text x="70" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Roma ikiye ayrıldı</text>
      <text x="190" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Avrupa&apos;nın etnik yapısı değişti</text>
      <line x1="20" y1="86" x2="240" y2="86" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="104" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          SONUÇ: İlk Çağ kapandı, Orta Çağ açıldı
        </text>
      </g>
      <text x="130" y="116" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">en ünlü hükümdar: Attila</text>
    </svg>
  );
}

/** 3 — Asya Hun vs Avrupa Hun: Mete ile Attila'nın karıştırılması. */
export function AsyaHunVsAvrupaHunTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Asya Hun ve Avrupa Hun farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Asya (Büyük) Hun → Mete Han
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Orta Asya&apos;da, ilk teşkilatlı devlet</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Avrupa Hun → Attila
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Avrupa&apos;da, Kavimler Göçü&apos;nü başlatan</text>
      <text x="130" y="96" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>iki farklı Hun devleti — hükümdarları ayrı</text>
    </svg>
  );
}

/** 4 — I. Kök Türk Devleti: "Türk" adını ilk kullanan devlet. */
export function GokturkFirstNameDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök Türk Devleti Türk adını ilk kullanan">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          I. Kök Türk (Göktürk) Devleti
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kuran: Bumin Kağan</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Türk&quot; adını DEVLET ADI olarak İLK kullanan
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Asya Hun&apos;dan farklı bir &quot;ilk&quot;tir</text>
    </svg>
  );
}

/** 5 — Discovery: Orhun Yazıtları hangi döneme ait? (I. mi II. Kök Türk mü) */
export function OrhunYazitlariTimelineDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Orhun Yazıtları zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Orhun Yazıtları hangi dönemden kalmadır?</text>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="24" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>I. Kök Türk</text>
        <text x="65" y="44" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Bumin Kağan</text>
      </g>
      <text x="130" y="24" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="24" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>II. Kök Türk</text>
        <text x="195" y="44" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Bilge Kağan, Kültigin, Tonyukuk</text>
      </g>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="76" textAnchor="middle" textLength="122" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ← Orhun Yazıtları BURADA
        </text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Türklerin ilk yazılı belgeleri, II. Kök Türk dönemine ait</text>
    </svg>
  );
}

/** 6 — İlk teşkilatlı devlet (Asya Hun) vs Türk adını ilk kullanan (Kök Türk). */
export function FirstOrganizedVsFirstNameTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İlk teşkilatlı devlet ve Türk adını ilk kullanan devlet farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Asya Hun → İLK TEŞKİLATLI devlet
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">düzenli devlet yapısı kuran ilk Türk devleti</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kök Türk → &quot;TÜRK&quot; ADINI İLK kullanan
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">devlet adında &quot;Türk&quot; kelimesi ilk kez burada</text>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>iki ayrı &quot;ilk&quot; — birbirinin yerine geçmez</text>
    </svg>
  );
}

/** 7 — Uygurlar: yerleşik hayata geçen ilk Türk topluluğu. */
export function UygurFirstSettledDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Uygurlar yerleşik hayata geçen ilk topluluk">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Uygurlar
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">konargöçer → YERLEŞİK hayata geçen İLK topluluk</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="64" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>matbaa + kâğıt</text>
        <text x="195" y="64" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>18 harfli alfabe</text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Mani ve Buda dinlerini benimsediler</text>
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>göçebelikten yerleşik düzene geçişin sembolü</text>
    </svg>
  );
}

/** 8 — Devlet yönetimi ve ordu: kağan, kut, kurultay, ikili teşkilat, onluk sistem. */
export function StateAndArmyDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Devlet yönetimi ve ordu">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">YÖNETİM</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="32" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Kağan + kut</text>
        <text x="65" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">yetki Gök Tanrı&apos;dan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="32" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Kurultay</text>
        <text x="195" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">danışma meclisi</text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ikili teşkilat: doğu-batı yönetimi</text>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="82" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ORDU</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="98" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          onluk sistem + ordu-millet anlayışı
        </text>
      </g>
    </svg>
  );
}

/** 9 — Göktürk alfabesi vs Uygur alfabesi karışıklığı. */
export function GokturkVsUygurAlphabetTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Göktürk ve Uygur alfabesi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Göktürk alfabesi → Orhun Yazıtları
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">II. Kök Türk dönemi, ilk Türkçe yazılı belge</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Uygur alfabesi → 18 harf
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ayrı bir alfabe, Uygur dönemine ait</text>
      <text x="130" y="94" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>iki alfabe farklı — Orhun Yazıtları Uygur&apos;la değil Göktürk&apos;le yazıldı</text>
    </svg>
  );
}

/** 10 — Din, yazı ve takvim: Gök Tanrı, kurgan/balbal, 12 Hayvanlı Takvim. */
export function ReligionWritingCalendarDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Din yazı ve takvim">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gök Tanrı (Tengri) inancı
        </text>
      </g>
      <text x="65" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>kurgan (mezar)</text>
      <text x="195" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>balbal (mezar taşı)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="64" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">12 Hayvanlı Türk Takvimi</text>
      <line x1="20" y1="74" x2="240" y2="74" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="90" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
        tek din DEĞİL — Budizm, Manihaizm, Musevilik de benimsendi
      </text>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">dinî çeşitlilik/hoşgörü</text>
    </svg>
  );
}

/** 11 — Genel "ilk"ler testi: kronolojik zaman çizelgesi. */
export function FinalFirstsWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel ilkler zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla &quot;ilk&quot;ler</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Asya Hun</text>
        <text x="35" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">ilk teşkilatlı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>375</text>
        <text x="95" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Kavimler Göçü</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="30" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Kök Türk</text>
        <text x="155" y="42" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Türk adı ilk</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="80" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>Uygur</text>
        <text x="220" y="92" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">yerleşik ilk</text>
      </g>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her &quot;ilk&quot; ayrı bir devlete/topluluğa aittir</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): dönemin "ilk"leri
 * NEDEN-SONUÇ zinciri olarak tek ekranda. Tarih bir KRONOLOJİ dersidir.
 */
export function FirstsMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 45, date: "İlk teşkilatlı", label: "Asya Hun", up: true, color: TEACH_PRIMARY, cause: "batıya göç" },
    { x: 140, date: "375", label: "Kavimler Göçü", up: false, color: TEACH_DANGER, cause: "İlk Çağ kapandı" },
    { x: 235, date: "Türk adı ilk", label: "I. Kök Türk", up: true, color: TEACH_WARNING, cause: "devlet parçalandı" },
    { x: 340, date: "ilk yazılı", label: "II. Kök Türk / Orhun", up: false, color: TEACH_SUCCESS, cause: "devlet yıkıldı" },
    { x: 460, date: "yerleşik ilk", label: "Uygurlar", up: true, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 520 140" className="h-auto w-full text-foreground" aria-label="İslamiyet Öncesi Türk Tarihi genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="505" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: n.color }}>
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
                  textLength={58}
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
      <text x="260" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her &quot;ilk&quot; farklı bir alana aittir: devlet, olay, ad, yazı, yaşam biçimi
      </text>
    </svg>
  );
}
