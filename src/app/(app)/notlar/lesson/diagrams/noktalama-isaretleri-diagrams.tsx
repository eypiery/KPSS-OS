import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-07 Noktalama İşaretleri için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Virgülün temel işlevi: eş görevli ögeleri ayırma. */
export function CommaBasicDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Virgülün eş görevli ögeleri ayırması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-base font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>kırmızı</tspan>, <tspan style={{ fill: TEACH_WARNING }}>sarı</tspan>, <tspan style={{ fill: TEACH_SUCCESS }}>mavi</tspan>
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">üç eş görevli öge (renk adları) virgülle ayrılır</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>sonuç: liste net okunur, ögeler ayırt edilir</text>
    </svg>
  );
}

/** 2 — Virgül anlam karışıklığını önler: aynı cümle, farklı virgül, farklı anlam. */
export function CommaMeaningDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Virgülün anlam ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>İhtiyar,</tspan> adama baktı.
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özne: İhtiyar (biri) — adama BAKTI</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          İhtiyar adama baktı.
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;ihtiyar adam&quot; tamlaması — biri O adama baktı</text>
      <text x="130" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>tek virgül, tamamen farklı anlam</text>
    </svg>
  );
}

/** 3 — Virgül konmayan yerler: "ki/de-da/mi" öncesi tuzağı. */
export function CommaBeforeConjunctionTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="ki de da mi öncesi virgül tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Duydum, ki gelmişsin.&quot; YANLIŞ
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;ki&quot; öncesi virgül KONMAZ</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Duydum ki gelmişsin.&quot; DOĞRU
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">aynı kural &quot;de/da&quot; ve &quot;mi&quot; için de geçerlidir</text>
    </svg>
  );
}

/** 4 — Noktalı virgülün iki kullanımı: bağımsız cümleleri ayırma. */
export function SemicolonDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Noktalı virgül kullanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="28" textAnchor="middle" className="text-base font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>Erken kalktı</tspan><tspan style={{ fill: TEACH_DANGER }}>;</tspan> <tspan style={{ fill: TEACH_SUCCESS }}>işe yetişti.</tspan>
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki bağımsız ama ANLAMCA BAĞLI cümle</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>sonuç: iki cümle arasındaki bağ vurgulanır</text>
    </svg>
  );
}

/** 5 — Virgül vs noktalı virgül karışıklığı. */
export function CommaVsSemicolonTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Virgül ve noktalı virgül farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Virgül: EŞ GÖREVLİ ögeleri ayırır
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kırmızı, sarı, mavi (tek cümle içinde)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Noktalı virgül: BAĞIMSIZ CÜMLELERİ ayırır
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ya da virgülle ayrılmış GRUPLARI birbirinden ayırır</text>
      <text x="130" y="96" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>ikisi FARKLI seviyede ayırma yapar</text>
    </svg>
  );
}

/** 6 — İki nokta ve üç nokta: açıklama öncesi vs tamamlanmamış anlatım. */
export function ColonEllipsisDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İki nokta ve üç nokta kullanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold">
          Şunu unutma<tspan style={{ fill: TEACH_PRIMARY }}>:</tspan> çalışmadan başarı olmaz.
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">İKİ NOKTA: sonrasında AÇIKLAMA gelir</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold">
          Belki gelir<tspan style={{ fill: TEACH_WARNING }}>...</tspan>
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ÜÇ NOKTA: cümle tamamlanmamış/sözü sürüyor</text>
      <text x="130" y="96" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>TDK&apos;de her zaman TAM ÜÇ nokta</text>
    </svg>
  );
}

/** 7 — Kesme işareti: çekim eki (var) vs yapım eki (yok). */
export function ApostropheDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesme işareti çekim ve yapım eki farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-base font-semibold">
          İstanbul<tspan style={{ fill: TEACH_SUCCESS }}>&apos;</tspan>da
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ÇEKİM eki (durum bildirir) → KESME VAR</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-base font-semibold" style={{ fill: TEACH_WARNING }}>
          Türkçe
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">YAPIM eki (yeni sözcük türetir) → KESME YOK</text>
    </svg>
  );
}

/** 8 — Tırnak, soru işareti, ünlem: üç farklı işaretin kullanım yerleri. */
export function QuoteQuestionExclamationDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Tırnak soru işareti ünlem kullanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;Yarın geleceğim.&quot; dedi. — TIRNAK: aktarma
        </text>
      </g>
      <line x1="20" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="52" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          Bugün geldin mi? — SORU İŞARETİ: soru anlamı
        </text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Ne güzel bir gün! — ÜNLEM: coşku/heyecan
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her işaret cümlenin TÜRÜNÜ/duygusunu sinyalliyor</text>
    </svg>
  );
}

/** 9 — Genel noktalama testi: birden fazla işaretin bir cümlede test edilmesi. */
export function FinalPunctuationWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel noktalama testi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ahmet, ki sınıf birincisiydi geldi.&quot; — 2 HATA
        </text>
      </g>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="50" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>
          &quot;ki&quot; öncesi virgül fazladan; cümle anlamca da bozuk
        </text>
      </g>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Sınıf birincisi olan Ahmet geldi.&quot; DÜZELTİLMİŞ
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her işaret kendi kuralına göre ayrı kontrol edilir</text>
    </svg>
  );
}
