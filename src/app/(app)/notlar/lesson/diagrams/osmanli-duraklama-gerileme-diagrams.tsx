import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-06 Osmanlı Duraklama ve Gerileme Dönemi için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Duraklamanın başlangıcı: iç sorunlar. */
export function DeclineBeginningDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Duraklamanın başlangıcı iç sorunlar">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Sokullu Mehmet Paşa&apos;nın ölümü (1579)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">duraklamanın başlangıcı kabul edilir</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="74" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Celali İsyanları</text>
        <text x="195" y="74" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Yeniçeri isyanları</text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">tımar sisteminin bozulması + saray kadınlarının etkisi</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>hepsi iç kaynaklı sorunlardır</text>
    </svg>
  );
}

/** 2 — II. Osman: yeniçerilerce öldürülen ilk padişah. */
export function IIOsmanFirstKilledDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Osman yeniçerilerce öldürülen ilk padişah">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          II. Osman (Genç Osman)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Yeniçeri Ocağını kaldırmak istedi</text>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          1622: yeniçerilerce öldürülen İLK padişah
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">bu bir &quot;ilk&quot; olarak sorulur</text>
    </svg>
  );
}

/** 3 — II. Osman vs III. Selim: ikisi de ıslahatçı ama farklı dönem/olay. */
export function IIOsmanVsIIISelimTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Osman ve III. Selim farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          II. Osman (1622) → Yeniçeri Ocağını kaldırmak istedi
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">XVII. yy, yeniçerilerce ÖLDÜRÜLDÜ</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          III. Selim (XVIII. yy) → Nizam-ı Cedit ordusu kurdu
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Kabakçı Mustafa İsyanı ile TAHTTAN İNDİRİLDİ</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de ıslahatçı ama yüzyıl, olay ve son farklı</text>
    </svg>
  );
}

/** 4 — IV. Murat: otorite ve Koçi Bey Risalesi. */
export function IVMuratAuthorityDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="IV. Murat otorite ve Koçi Bey Risalesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          IV. Murat
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sert tedbirlerle otoriteyi sağladı; Bağdat&apos;ı geri aldı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="66" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Koçi Bey Risalesi
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">bozulmanın nedenlerini anlatan rapor, IV. Murat&apos;a sunuldu</text>
    </svg>
  );
}

/** 5 — Discovery: Karlofça neden dönüm noktası? */
export function KarlofcaDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Karlofça Antlaşması dönüm noktası keşfi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Bir kuşatma başarısız olunca ne değişti?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          II. Viyana Kuşatması (1683) — başarısız
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Karlofça Antlaşması (1699)
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Osmanlı İLK KEZ büyük toprak kaybetti</text>
      <text x="130" y="106" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Batı karşısında gerilemenin belgesi</text>
    </svg>
  );
}

/** 6 — Karlofça (1699) vs Küçük Kaynarca (1774). */
export function KarlofcaVsKucukKaynarcaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Karlofça ve Küçük Kaynarca farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Karlofça (1699) → İLK büyük toprak kaybı
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Avusturya vb. — gerilemeye GEÇİŞ</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Küçük Kaynarca (1774) → EN AĞIR antlaşma
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Rusya — Kırım süreci başladı</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>75 yıl arayla, farklı taraf ve sonuç</text>
    </svg>
  );
}

/** 7 — Lale Devri: Batı'ya yöneliş. */
export function LaleDevriDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Lale Devri Batıya yöneliş">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Lale Devri (1718-1730)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">III. Ahmet — Nevşehirli Damat İbrahim Paşa</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>ilk matbaa</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ilk itfaiye</text>
      </g>
      <text x="65" y="72" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">İbrahim Müteferrika</text>
      <text x="195" y="72" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">+ çiçek aşısı</text>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Batı&apos;ya yöneliş, elçilikler, fabrikalar</text>
      <text x="130" y="100" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>Patrona Halil İsyanı ile son buldu</text>
    </svg>
  );
}

/** 8 — Küçük Kaynarca Antlaşması: en ağır sonuçlar. */
export function KucukKaynarcaConsequencesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Küçük Kaynarca Antlaşması sonuçları">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Küçük Kaynarca Antlaşması (1774)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Rusya ile — en ağır antlaşmalardan</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Kırım&apos;a &quot;bağımsızlık&quot;</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Rusya&apos;ya kapitülasyon</text>
      </g>
      <text x="65" y="72" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">fiilen Rus etkisine girdi</text>
      <text x="195" y="72" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">+ Ortodoks koruyuculuğu</text>
      <text x="130" y="90" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Kırım&apos;ın elden çıkma sürecini başlattı</text>
    </svg>
  );
}

/** 9 — Kabakçı Mustafa (III. Selim) vs Patrona Halil (Lale Devri). */
export function KabakciVsPatronaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kabakçı Mustafa ve Patrona Halil isyanları">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Patrona Halil İsyanı → Lale Devri&apos;ni BİTİRDİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">III. Ahmet dönemi, 1730</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Kabakçı Mustafa İsyanı → III. Selim&apos;i DEVİRDİ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Nizam-ı Cedit&apos;e tepki, 1807</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>iki ayrı isyan, iki ayrı dönem/padişah</text>
    </svg>
  );
}

/** 10 — III. Selim: Nizam-ı Cedit ve ıslahatların ortak özelliği. */
export function NizamiCeditAndReformNatureDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="III. Selim Nizam-ı Cedit ve ıslahatların özelliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          III. Selim → Nizam-ı Cedit (yeni düzen ordusu)
        </text>
      </g>
      <text x="130" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Batı tarzı askerî okullar ve ıslahatlar</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="62" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
        XVII-XVIII. yy ıslahatları KİŞİYE dayalı, KÖKLÜ değil
      </text>
      <text x="130" y="78" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">padişah/sadrazam değişince ıslahat da söner</text>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>asıl köklü değişim Tanzimat (1839) ile gelir</text>
    </svg>
  );
}

/** 11 — Genel padişah-ıslahat-antlaşma-isyan eşleştirme testi. */
export function FinalReformMatchingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 125" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel ıslahat eşleştirme zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Duraklama-Gerileme</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="35" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>1622</text>
        <text x="35" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">II. Osman</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="95" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1699</text>
        <text x="95" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Karlofça</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="155" y="32" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1718-30</text>
        <text x="155" y="44" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Lale Devri</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="85" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>1774</text>
        <text x="220" y="97" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">K. Kaynarca</text>
      </g>
      <text x="130" y="117" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her tarih farklı bir padişah/olaya aittir</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Sokullu'nun
 * ölümünden III. Selim'e NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function DuraklamaGerilemeMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 40, date: "1579", label: "Sokullu öldü", up: true, color: TEACH_DANGER, cause: "otorite boşluğu" },
    { x: 130, date: "1622", label: "II. Osman", up: false, color: TEACH_WARNING, cause: "Viyana bozgunu" },
    { x: 220, date: "1699", label: "Karlofça", up: true, color: TEACH_DANGER, cause: "Batı'ya yöneliş" },
    { x: 320, date: "1718-30", label: "Lale Devri", up: false, color: TEACH_PRIMARY, cause: "Rus baskısı" },
    { x: 420, date: "1774", label: "K. Kaynarca", up: true, color: TEACH_DANGER, cause: "yeni ordu denemesi" },
    { x: 520, date: "1807", label: "III. Selim", up: false, color: TEACH_WARNING },
  ];
  return (
    <svg viewBox="0 0 580 140" className="h-auto w-full text-foreground" aria-label="Osmanlı Duraklama ve Gerileme genel neden-sonuç zaman çizelgesi">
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
      <text x="290" y="130" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her ıslahat kişiye bağlı kaldı, köklü değişim Tanzimat&apos;ı bekledi
      </text>
    </svg>
  );
}
