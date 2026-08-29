import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-09 Sözcük Türleri için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Temel ilke: tür, cümledeki göreve göre belirlenir. */
export function WordTypeByRoleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sözcük türü belirleme ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;Bu kalem güzel.&quot; → &quot;bu&quot; = SIFAT
        </text>
      </g>
      <text x="130" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">isimle birlikte (kalem&apos;i niteliyor)</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Bu benim.&quot; → &quot;bu&quot; = ZAMİR
        </text>
      </g>
      <text x="130" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tek başına (ismin yerini tutuyor)</text>
      <text x="130" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>aynı sözcük, cümledeki GÖREVE göre farklı tür</text>
    </svg>
  );
}

/** 2 — İsim tamlamaları: belirtili, belirtisiz, takısız. */
export function NounPhraseDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İsim tamlaması türleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>BELİRTİLİ</text>
        <text x="65" y="40" textAnchor="middle" className="fill-current text-[10px]">evin kapısı</text>
        <text x="65" y="53" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">her iki öge ekli</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>BELİRTİSİZ</text>
        <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px]">ev kapısı</text>
        <text x="195" y="53" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">yalnız tamlanan ekli</text>
      </g>
      <line x1="20" y1="63" x2="240" y2="63" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>TAKISIZ: demir kapı</text>
        <text x="130" y="95" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ikisi de eksiz</text>
      </g>
    </svg>
  );
}

/** 3 — Takısız isim tamlaması vs sıfat tamlaması: neyden yapılmış vs nasıl. */
export function UnmarkedPhraseVsAdjectiveTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Takısız tamlama ve sıfat tamlaması farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          demir kapı → &quot;NEYDEN yapılmış?&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">takısız İSİM TAMLAMASI (demir bir isimdir/madde)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          güzel kapı → &quot;NASIL bir kapı?&quot;
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">SIFAT TAMLAMASI (güzel bir niteliktir)</text>
    </svg>
  );
}

/** 4 — Sıfat türleri: niteleme ve belirtme (işaret/sayı/belgisiz/soru). */
export function AdjectiveTypesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıfat türleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>NİTELEME: &quot;nasıl?&quot; → güzel ev</text>
      </g>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="45" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">BELİRTME sıfatları:</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="62" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>işaret: bu ev</text>
        <text x="195" y="62" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>sayı: üç kalem</text>
        <text x="65" y="78" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>belgisiz: bazı insan</text>
        <text x="195" y="78" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>soru: hangi kitap</text>
      </g>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tüm sıfatlar isimden ÖNCE gelir</text>
    </svg>
  );
}

/** 5 — Adlaşmış sıfat: isim düşünce sıfat isim yerine geçer. */
export function NominalizedAdjectiveDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Adlaşmış sıfat">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold">
          <tspan style={{ fill: TEACH_WARNING }}>Küçük</tspan> çocuk ağladı.
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;küçük&quot;: sıfat (çocuk&apos;u niteliyor)</text>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-lg">↓ isim (çocuk) DÜŞERSE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Küçük ağladı. → ADLAŞMIŞ SIFAT
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sıfat artık isim GİBİ, tek başına kullanılıyor</text>
    </svg>
  );
}

/** 6 — Zamir türleri: kişi, işaret, belgisiz, soru, ilgi zamiri. */
export function PronounTypesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Zamir türleri">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ismin YERİNİ TUTAR, tek başına kullanılır</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="52" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>kişi: o, biz</text>
        <text x="130" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>işaret: bu, şu</text>
        <text x="208" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>belgisiz: kimse</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>soru: kim, ne</text>
        <text x="185" y="60" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>ilgi: seninki (-ki)</text>
      </g>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>beş tür, hepsi isim YERİNE geçer</text>
    </svg>
  );
}

/** 7 — İşaret sıfatı vs işaret zamiri: en kritik ayrım. */
export function DemonstrativeAdjectiveVsPronounTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="İşaret sıfatı ve işaret zamiri farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;bu ev&quot; → İŞARET SIFATI
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;bu&quot;, isimle (ev) birlikte kullanılmış</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;bu benim&quot; → İŞARET ZAMİRİ
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;bu&quot;, TEK BAŞINA (ismin yerini tutuyor)</text>
    </svg>
  );
}

/** 8 — Zarf: durum, zaman, yer-yön, miktar. */
export function AdverbDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Zarf türleri">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">FİİLİ, sıfatı veya başka zarfı ETKİLER</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>durum: hızlı koştu</text>
        <text x="195" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>zaman: dün geldi</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>yer-yön: içeri girdi</text>
        <text x="195" y="60" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>miktar: çok yedi</text>
      </g>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>hepsi FİİLE bağlanır — isme değil</text>
    </svg>
  );
}

/** 9 — Sıfat vs zarf: aynı sözcük, farklı hedef (isim vs fiil). */
export function AdjectiveVsAdverbTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıfat ve zarf farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;hızlı araba&quot; → SIFAT (İSMİ niteler)
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">arabanın NASIL bir araba olduğunu söylüyor</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;hızlı koştu&quot; → ZARF (FİİLİ etkiler)
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">koşma eyleminin NASIL yapıldığını söylüyor</text>
    </svg>
  );
}

/** 10 — Edat vs bağlaç: çıkarma testi. */
export function PostpositionVsConjunctionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Edat ve bağlaç farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Senin İÇİN geldim.&quot; → çıkar: bozulur
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">EDAT — cümle anlamını tek başına tamamlar</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Geldim VE gördüm.&quot; → çıkar: bozulmaz
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">BAĞLAÇ — yalnızca iki ögeyi birbirine bağlar</text>
      <text x="130" y="96" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>çıkarma testi ikisini kesin ayırır</text>
    </svg>
  );
}

/** 11 — Genel tür testi: bir cümlede birden fazla tür bir arada. */
export function FinalWordTypeWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel sözcük türü testi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;Ah, bu güzel çocuk ne kadar hızlı koştu!&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Ah! → ünlem</text>
        <text x="150" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>bu → sıfat</text>
        <text x="220" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>güzel → sıfat</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="54" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>ne kadar → zarf (miktar)</text>
        <text x="200" y="54" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>hızlı → zarf</text>
      </g>
      <line x1="20" y1="66" x2="240" y2="66" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="86" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>her sözcüğün türü kendi CÜMLE İÇİ görevine göre çözülür</text>
    </svg>
  );
}
