import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-13 Atatürk Dönemi İç ve Dış Politika için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Çok partili hayat denemeleri: Terakkiperver ve Serbest Cumhuriyet. */
export function MultiPartyPartiesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Çok partili hayat denemeleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ÇOK PARTİLİ HAYAT DENEMELERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Terakkiperver Cumhuriyet Fırkası (1924)
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Kâzım Karabekir, Rauf Orbay — İLK muhalefet</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Serbest Cumhuriyet Fırkası (1930)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Fethi Okyar — İKİNCİ deneme</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>çok partili hayat 1945 sonrası yerleşti</text>
    </svg>
  );
}

/** 2 — Şeyh Sait İsyanı ve Menemen Olayı. */
export function RebellionsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Şeyh Sait İsyanı ve Menemen Olayı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Şeyh Sait İsyanı (1925)
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">rejime/laikliğe karşı İLK büyük ayaklanma (Doğu)</text>
      <text x="130" y="46" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>→ Takrir-i Sükûn Kanunu çıkarıldı</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Menemen Olayı (1930)
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">laiklik karşıtı ayaklanma — Kubilay şehit edildi</text>
    </svg>
  );
}

/** 3 — Terakkiperver vs Serbest Cumhuriyet. */
export function TerakkiVsSerbestTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Terakkiperver ve Serbest Cumhuriyet farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Terakkiperver → Şeyh Sait sonrası KAPATILDI
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1924, Kâzım Karabekir — Takrir-i Sükûn ile</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Serbest Cumhuriyet → KENDİNİ FESHETTİ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1930, Fethi Okyar — rejim karşıtları toplanınca</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri kapatıldı, diğeri kendi sona erdirdi</text>
    </svg>
  );
}

/** 4 — Dış politikanın temel ilkesi ve Musul sorunu. */
export function ForeignPolicyPrincipleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dış politika ilkesi ve Musul sorunu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;Yurtta sulh, cihanda sulh&quot;
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tam bağımsızlık, barışçılık, Misak-ı Millî</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Musul Sorunu → İngiltere ile
        </text>
      </g>
      <text x="130" y="76" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">1926: Musul Irak&apos;a (İngiliz mandası) bırakıldı</text>
      <text x="130" y="92" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Şeyh Sait İsyanı zayıflığı da tavizde etkili oldu</text>
    </svg>
  );
}

/** 5 — Discovery: Boğazlar sorunu nasıl çözüldü? */
export function BogazlarDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Boğazlar sorunu Montrö keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Lozan&apos;da sınırlanan Boğazlar egemenliği nasıl geri kazanıldı?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Montrö Boğazlar Sözleşmesi (1936)
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Türkiye&apos;ye TAM EGEMENLİK/denetim hakkı
        </text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>büyük bir diplomatik başarı</text>
    </svg>
  );
}

/** 6 — Montrö vs Lozan. */
export function MontroVsLozanTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Montrö ve Lozan farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Lozan (1923) → Boğazlar SINIRLI egemenlik
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">uluslararası denetim vardı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Montrö (1936) → TAM egemenlik
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Lozan&apos;daki sınırlama KALDIRILDI</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Montrö, Lozan&apos;ı Türkiye lehine GÜNCELLER</text>
    </svg>
  );
}

/** 7 — Hatay sorunu. */
export function HatayDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Hatay sorunu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Hatay Sorunu — Fransa (Suriye) ile
        </text>
      </g>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="0.5" />
      <text x="65" y="48" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>1938: bağımsız devlet</text>
      <text x="195" y="48" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>1939: Türkiye&apos;ye katıldı</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="78" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
        katılım Atatürk&apos;ün ÖLÜMÜNDEN SONRA
      </text>
      <text x="130" y="94" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">süreç Atatürk döneminde başladı</text>
    </svg>
  );
}

/** 8 — Hatay'ın bağımsızlığı vs Türkiye'ye katılması. */
export function HatayIndependenceVsJoiningTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Hatay bağımsızlığı ve katılması farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1938 → Hatay BAĞIMSIZ devlet oldu
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Atatürk HAYATTAYKEN</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          1939 → Türkiye&apos;ye KATILDI
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Atatürk&apos;ün ÖLÜMÜNDEN SONRA</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>&quot;Atatürk döneminde katıldı&quot; YANLIŞTIR</text>
    </svg>
  );
}

/** 9 — Paktlar: Balkan Antantı ve Sadabat Paktı. */
export function PactsDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Balkan Antantı ve Sadabat Paktı">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">GÜVENLİK PAKTLARI</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Balkan Antantı (1934)
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Türkiye, Yunanistan, Romanya, Yugoslavya</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Sadabat Paktı (1937)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Türkiye, İran, Irak, Afganistan</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>+ Milletler Cemiyeti&apos;ne giriş (1932)</text>
    </svg>
  );
}

/** 10 — Balkan Antantı vs Sadabat Paktı. */
export function BalkanVsSadabatTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Balkan Antantı ve Sadabat Paktı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Balkan Antantı (1934) → BATI güvenliği
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Yunanistan, Romanya, Yugoslavya</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Sadabat Paktı (1937) → DOĞU güvenliği
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İran, Irak, Afganistan</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>farklı yön, farklı üye devletler</text>
    </svg>
  );
}

/** 11 — Genel iç-dış politika zaman çizelgesi. */
export function FinalPoliticsTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel iç dış politika zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla İç-Dış Politika</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="30" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_WARNING }}>1925</text>
        <text x="30" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Şeyh Sait</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1932-34</text>
        <text x="90" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Milletler C./Balkan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="150" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1936-37</text>
        <text x="150" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Montrö/Sadabat</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_DANGER }}>1938-39</text>
        <text x="220" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Hatay</text>
      </g>
      <text x="130" y="122" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her sorun ayrı bir tarihte, ayrı bir devletle çözüldü</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): Terakkiperver'den
 * Hatay'a NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function IcDisPolitikaMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 35, date: "1924", label: "Terakkiperver", up: true, color: TEACH_WARNING, cause: "Şeyh Sait çıktı" },
    { x: 130, date: "1925-26", label: "Şeyh Sait/Musul", up: false, color: TEACH_DANGER, cause: "zayıflık Musul'a etki etti" },
    { x: 240, date: "1930", label: "Serbest F./Menemen", up: true, color: TEACH_WARNING, cause: "barış arayışı" },
    { x: 350, date: "1932-34", label: "M. Cemiyeti/Balkan", up: false, color: TEACH_PRIMARY, cause: "Boğazlar sırası geldi" },
    { x: 460, date: "1936-37", label: "Montrö/Sadabat", up: true, color: TEACH_SUCCESS, cause: "son sorun kaldı" },
    { x: 560, date: "1938-39", label: "Hatay", up: false, color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 610 140" className="h-auto w-full text-foreground" aria-label="Atatürk Dönemi İç ve Dış Politika genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="595" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
      {nodes.map((n, i) => (
        <g key={n.x} className={HOVER_HIGHLIGHT}>
          <circle cx={n.x} cy={70} r={4} style={{ fill: n.color }} />
          <line x1={n.x} y1={70} x2={n.x} y2={n.up ? 57 : 83} stroke={n.color} strokeWidth="1" />
          <text x={n.x} y={n.up ? 44 : 105} textAnchor="middle" className="text-[8px] font-semibold tabular-nums" style={{ fill: n.color }}>
            {n.date}
          </text>
          <text x={n.x} y={n.up ? 56 : 117} textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">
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
        içeride demokrasi denemesi, dışarıda sorunları teker teker çözme
      </text>
    </svg>
  );
}
