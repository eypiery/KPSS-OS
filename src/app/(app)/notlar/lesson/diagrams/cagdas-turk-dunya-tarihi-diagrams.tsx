import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-14 Çağdaş Türk ve Dünya Tarihi için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — II. Dünya Savaşı blokları: Mihver ve Müttefikler. */
export function WwiiBlocsDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="II. Dünya Savaşı blokları">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">II. DÜNYA SAVAŞI (1939-1945)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Mihver Devletleri
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Almanya, İtalya, Japonya</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Müttefikler
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">İngiltere, Fransa, SSCB, ABD</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Türkiye bu savaşta taraf olmadı</text>
    </svg>
  );
}

/** 2 — Türkiye'nin tarafsızlığı ve BM kurucu üyeliği. */
export function TurkeyNeutralityDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Türkiye tarafsızlık ve BM kurucu üyeliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          1939-1945 → Türkiye TARAFSIZ
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">İsmet İnönü dönemi — fiilen savaşa girmedi</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Şubat 1945 → sembolik savaş ilanı
        </text>
      </g>
      <text x="130" y="78" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Almanya ve Japonya&apos;ya karşı</text>
      <line x1="20" y1="88" x2="240" y2="88" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="101" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>1945: Birleşmiş Milletler&apos;e KURUCU üye</text>
    </svg>
  );
}

/** 3 — Tarafsızlık vs sembolik savaş ilanı. */
export function NeutralityVsDeclarationTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Tarafsızlık ve sembolik savaş ilanı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Türkiye savaşa FİİLEN GİRMEDİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">büyük bölümünde tarafsız kaldı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Şubat 1945 ilanı yalnızca SEMBOLİK
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">amaç: BM kurucu üyeliği</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>&quot;Türkiye savaşa girdi&quot; YANLIŞTIR</text>
    </svg>
  );
}

/** 4 — Soğuk Savaş blokları ve Türkiye'nin Batı'ya yaklaşması. */
export function ColdWarBlocsDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Soğuk Savaş blokları">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">SOĞUK SAVAŞ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          ABD (Batı Bloku)
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">sıcak çatışmaya dönüşmeyen rekabet</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          SSCB (Doğu Bloku)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Türkiye&apos;den boğazlarda üs/toprak istedi</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>bu talep Türkiye&apos;yi Batı&apos;ya yaklaştırdı</text>
    </svg>
  );
}

/** 5 — Discovery: Truman Doktrini ve Marshall Planı. */
export function TrumanMarshallDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Truman Doktrini ve Marshall Planı keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">ABD, Türkiye&apos;ye Batı Bloku&apos;nda nasıl destek verdi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1947: Truman Doktrini
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">askerî-siyasi destek</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1947-48: Marshall Planı
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ekonomik yardım</text>
      <text x="130" y="103" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ikisi de Türkiye ve Yunanistan&apos;a</text>
    </svg>
  );
}

/** 6 — Truman Doktrini vs Marshall Planı. */
export function TrumanVsMarshallTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Truman Doktrini ve Marshall Planı farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Truman Doktrini → ASKERÎ-SİYASİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1947, doktrin niteliğinde</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Marshall Planı → EKONOMİK YARDIM
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1947-48, yardım planı niteliğinde</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de 1947/ABD ama TÜRÜ farklı</text>
    </svg>
  );
}

/** 7 — Kore Savaşı katkısı ve NATO üyeliği. */
export function NatoMembershipDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="NATO üyeliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1950 → Kore Savaşı&apos;na asker gönderildi
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Türkiye&apos;nin Batı Bloku&apos;na katkısı</text>
      <text x="130" y="46" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="56" x2="240" y2="56" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          1952 → NATO&apos;ya ÜYE oldu
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Kore katkısı üyeliği kolaylaştırdı</text>
    </svg>
  );
}

/** 8 — BM vs NATO üyeliği. */
export function BmVsNatoTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="BM ve NATO üyeliği farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          BM (1945) → KURUCU üye
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">II. Dünya Savaşı sonunda</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          NATO (1952) → SONRADAN üye
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Soğuk Savaş döneminde, Kore katkısıyla</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>katılım biçimi ve tarihi FARKLI</text>
    </svg>
  );
}

/** 9 — Yumuşama, SSCB'nin dağılması ve küreselleşme. */
export function DetenteGlobalizationDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Yumuşama ve küreselleşme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="16" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Yumuşama → blok gerginliği azaldı
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="50" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          1991 → SSCB DAĞILDI
        </text>
      </g>
      <text x="130" y="64" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Soğuk Savaş sona erdi</text>
      <line x1="20" y1="74" x2="240" y2="74" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="92" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          bağımsız Türk cumhuriyetleri doğdu
        </text>
      </g>
      <text x="130" y="107" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Azerbaycan, Kazakistan, Kırgızistan, Özbekistan, Türkmenistan</text>
    </svg>
  );
}

/** 10 — Genel çağdaş tarih zaman çizelgesi. */
export function FinalContemporaryTimelineWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 130" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel çağdaş tarih zaman çizelgesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kronolojik sırayla Çağdaş Türk ve Dünya Tarihi</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="1" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="30" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_WARNING }}>1945</text>
        <text x="30" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">BM kurucu üye</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1947</text>
        <text x="90" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Truman/Marshall</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="150" y="34" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_SUCCESS }}>1950-52</text>
        <text x="150" y="45" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">Kore/NATO</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="220" y="90" textAnchor="middle" className="text-[7px] font-semibold" style={{ fill: TEACH_DANGER }}>1991</text>
        <text x="220" y="101" textAnchor="middle" className="fill-current text-[7px] text-muted-foreground">SSCB dağıldı</text>
      </g>
      <text x="130" y="122" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>tarafsızlıktan NATO üyeliğine, bloklardan bağımsızlığa</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): tarafsızlıktan
 * SSCB'nin dağılmasına NEDEN-SONUÇ zinciri, tek ekranda.
 */
export function CagdasMasterTimelineDiagram() {
  const nodes: Array<{ x: number; date: string; label: string; up: boolean; color: string; cause?: string }> = [
    { x: 35, date: "1939-45", label: "II. Dünya Savaşı", up: true, color: TEACH_DANGER, cause: "BM kurucu üyeliği" },
    { x: 150, date: "1945", label: "BM", up: false, color: TEACH_SUCCESS, cause: "SSCB baskısı" },
    { x: 260, date: "1947", label: "Truman/Marshall", up: true, color: TEACH_PRIMARY, cause: "Kore katkısı" },
    { x: 380, date: "1950-52", label: "Kore/NATO", up: false, color: TEACH_SUCCESS, cause: "yumuşama süreci" },
    { x: 490, date: "1991", label: "SSCB Dağıldı", up: true, color: TEACH_DANGER },
  ];
  return (
    <svg viewBox="0 0 540 140" className="h-auto w-full text-foreground" aria-label="Çağdaş Türk ve Dünya Tarihi genel neden-sonuç zaman çizelgesi">
      <line x1="15" y1="70" x2="525" y2="70" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground" />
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
                  textLength={64}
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
        tarafsızlıktan NATO üyeliğine: her adım bir öncekinin sonucudur
      </text>
    </svg>
  );
}
