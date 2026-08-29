import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-06 Yazım Kuralları için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Büyük harf kullanımı: cümle başı, özel ad, kesme işareti. */
export function CapitalizationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Büyük harf kullanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Cümle başı ve özel adlar BÜYÜK harf
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Ahmet, Ankara, Türkçe</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Ankara&apos;da, Ahmet&apos;in
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özel ada gelen ÇEKİM eki kesme işaretiyle ayrılır</text>
    </svg>
  );
}

/** 2 — Özel ad ekleri tuzağı: yapım eki kesme almaz, çekim eki alır. */
export function ProperNounSuffixTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Özel ad eki tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Türk&apos;çe&quot; YANLIŞ
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;-çe&quot; bir YAPIM ekidir, yeni sözcük türetir</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Türkçe&quot; DOĞRU (kesme YOK)
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yapım eki kesme almaz; yalnız ÇEKİM eki (Ankara&apos;da) alır</text>
    </svg>
  );
}

/** 3 — "de/da" bağlaç mı ek mi: çıkarma testi. */
export function DeDaBaglacVsEkDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="de-da bağlaç ve ek ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Sen de gel.&quot; → &quot;Sen gel.&quot; (bozulmaz)
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">BAĞLAÇ → AYRI yazılır</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;evde&quot; → &quot;ev&quot; (anlam bozulur)
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">EK (bulunma durumu) → BİTİŞİK yazılır</text>
    </svg>
  );
}

/** 4 — "de/da" kesme işareti ve benzeşme tuzağı. */
export function DeDaApostropheTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="de-da kesme ve benzeşme tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ali&apos;de geldi&quot; YANLIŞ
        </text>
        <text x="130" y="38" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;kitap ta güzel&quot; YANLIŞ
        </text>
      </g>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Ali de geldi&quot; / &quot;kitap da güzel&quot; DOĞRU
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bağlaç KESME almaz, benzeşmez (asla &quot;te/ta&quot; olmaz)</text>
    </svg>
  );
}

/** 5 — "de/da" ayrımını cümlede uygulama: worked örnek. */
export function DeDaWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="de-da worked örnek">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-xs">&quot;Ahmet de sınıfta ödevini yaptı.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" textLength="152" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>&quot;de&quot;: çıkar → &quot;Ahmet sınıfta...&quot;</text>
        <text x="80" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bozulmaz → BAĞLAÇ, ayrı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" textLength="122" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>&quot;-ta&quot;: çıkar → &quot;sınıf ödevini&quot;</text>
        <text x="195" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bozulur → EK, bitişik</text>
      </g>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>aynı cümlede iki farklı &quot;de/da&quot; türü bir arada olabilir</text>
    </svg>
  );
}

/** 6 — "ki" bağlaç mı ek mi. */
export function KiBaglacVsEkDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="ki bağlaç ve ek ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Duydum ki gelmişsin.&quot; → BAĞLAÇ, AYRI
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki cümleyi birbirine bağlar</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;seninki, akşamki&quot; → EK, BİTİŞİK
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ilgi zamiri / sıfat yapan ek, isme/zamire eklenir</text>
    </svg>
  );
}

/** 7 — Kalıplaşmış "ki"ler: istisna bitişik yapılar. */
export function KiExceptionDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kalıplaşmış ki istisnaları">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">&quot;ki her zaman ayrı&quot; genellemesi YANLIŞ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="42" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>çünkü</text>
        <text x="130" y="42" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>belki</text>
        <text x="195" y="42" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>sanki</text>
        <text x="65" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>halbuki</text>
        <text x="140" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>mademki</text>
        <text x="210" y="60" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>oysaki</text>
      </g>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>bu 6 kalıp KALICI olarak BİTİŞİK yazılır (istisna)</text>
    </svg>
  );
}

/** 8 — Soru eki "mi": her zaman ayrı, sonraki eke bitişir. */
export function QuestionMiDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Soru eki mi yazımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;güzelmi?&quot; YANLIŞ
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">soru eki HER ZAMAN ayrı yazılır</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;güzel mi?&quot; / &quot;Gelecek misin?&quot; DOĞRU
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kendinden SONRAKİ kişi ekine (-sin) bitişir</text>
    </svg>
  );
}

/** 9 — Birleşik sözcükler: ses olayı/anlam kayması varsa bitişik. */
export function CompoundWordDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Birleşik sözcük yazımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          kahvaltı (kahve+altı), hissetmek → BİTİŞİK
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ses düşmesi/türemesi veya anlam kayması VAR</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          yardım etmek, terk etmek → AYRI
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ses olayı YOK, anlam kelimelerin toplamı kadar</text>
    </svg>
  );
}

/** 10 — Genel yanlış-doğru testi: birden fazla kuralın bir arada uygulanması. */
export function FinalWrongRightWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel yazım testi worked örnek">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ankarada&apos;ki hava güzelmi?&quot; — 3 HATA
        </text>
      </g>
      <line x1="20" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="52" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>Ankara&apos;da (kesme eksik) — ki (ek, bitişik olmalı) — mi (ayrı olmalı)</text>
      </g>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="86" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Ankara&apos;daki hava güzel mi?&quot; DOĞRU
        </text>
      </g>
    </svg>
  );
}
