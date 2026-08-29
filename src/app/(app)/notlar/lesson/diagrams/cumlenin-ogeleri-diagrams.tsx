import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-11 Cümlenin Ögeleri için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Öge bulma sırası: yüklemden başlayan akış. */
export function PredicateFirstDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Öge bulma sırası">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ÖGE BULMA SIRASI</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="15" y="22" width="70" height="22" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="50" y="36" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_PRIMARY }}>1. YÜKLEM</text>
      </g>
      <text x="93" y="37" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="100" y="22" width="60" height="22" rx="4" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
        <text x="130" y="36" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_SUCCESS }}>2. ÖZNE</text>
      </g>
      <text x="163" y="37" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="170" y="22" width="70" height="22" rx="4" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="205" y="36" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_WARNING }}>3. NESNE</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="30" y="58" width="100" height="22" rx="4" fill="none" stroke={TEACH_DANGER} strokeWidth="1.5" />
        <text x="80" y="72" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_DANGER }}>4. DOLAYLI TÜMLEÇ</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="140" y="58" width="100" height="22" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="190" y="72" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_PRIMARY }}>5. ZARF TÜMLECİ</text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>bu sıra ZORUNLUDUR — yüklemsiz öge bulunmaz</text>
    </svg>
  );
}

/** 2 — Özne türleri: gerçek, sözde, gizli. */
export function SubjectTypesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Özne türleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ÖZNE TÜRLERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="60" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>gerçek: Ali geldi</text>
        <text x="60" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">işi bizzat yapan</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="200" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>sözde: Cam kırıldı</text>
        <text x="200" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">edilgen, etkilenen</text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>gizli: Geldik → &quot;biz&quot;</text>
        <text x="130" y="95" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">yazılmaz, kişi ekinden anlaşılır</text>
      </g>
    </svg>
  );
}

/** 3 — Gerçek özne vs sözde özne: edilgen çatı testi. */
export function RealVsPseudoSubjectTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Gerçek ve sözde özne farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Ali geldi. → GERÇEK özne
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">etken çatı — &quot;Ali&quot; işi bizzat yapıyor</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Cam kırıldı. → SÖZDE özne
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">edilgen çatı — &quot;cam&quot; işi yapmıyor, işten etkileniyor</text>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[9px]" style={{ fill: TEACH_DANGER }}>sözde özne YALNIZ edilgen çatıda aranır</text>
    </svg>
  );
}

/** 4 — Nesne türleri: belirtili ve belirtisiz. */
export function ObjectTypesDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Nesne türleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">NESNE TÜRLERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
          belirtili: kitab<tspan style={{ fill: TEACH_SUCCESS }}>ı</tspan> okudu
        </text>
        <text x="65" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">-i eki var — &quot;neyi?&quot;</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>belirtisiz: kitap okudu</text>
        <text x="195" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">eksiz — &quot;ne?&quot;</text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="80" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>ikisi de nesnedir; ayrım -i ekinin varlığıdır</text>
    </svg>
  );
}

/** 5 — Discovery: nesne "ne" mi özne "ne yaptı" mı sorusu. */
export function ObjectVsSubjectQuestionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Nesne ve özne soru kalıbı ayrımı">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="16" textAnchor="middle" className="fill-current text-sm">&quot;Kitap masada duruyor.&quot; — &quot;ne&quot; sorusu nereye gider?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Ne duruyor?&quot; → kitap (ÖZNE)
        </text>
      </g>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Ne yaptı?&quot; sorusuyla bulunan ayrı — belirtisiz NESNE
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">soru kalıbı farklı: &quot;ne yaptı/oldu&quot; özne, &quot;neyi/ne&quot; nesnedir</text>
    </svg>
  );
}

/** 6 — Dolaylı tümleç: yönelme, bulunma, ayrılma. */
export function IndirectObjectDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dolaylı tümleç ekleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">DOLAYLI TÜMLEÇ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>yönelme: okula gitti</text>
        <text x="65" y="48" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">-e — kime/nereye?</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="36" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>bulunma: evde kaldı</text>
        <text x="195" y="48" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">-de — nerede?</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>ayrılma: okuldan geldi</text>
        <text x="130" y="82" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">-den — nereden/kimden?</text>
      </g>
      <line x1="20" y1="90" x2="240" y2="90" stroke="currentColor" strokeWidth="0.5" />
    </svg>
  );
}

/** 7 — Zarf tümleci vs dolaylı tümleç: yer/sebep tuzağı. */
export function AdverbialVsIndirectTrapDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Zarf tümleci ve dolaylı tümleç farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Evde kaldı. → DOLAYLI (nerede?)
        </text>
      </g>
      <line x1="20" y1="30" x2="240" y2="30" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="48" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          Hızlı koştu. → ZARF (nasıl?)
        </text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          Soğuktan üşüdü. → -den eki var AMA zarf!
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">&quot;nereden?&quot; değil &quot;niçin?&quot; sorusuna cevap veriyor</text>
      <text x="130" y="105" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ekin kendisi değil, SORDUĞU soru türü belirler</text>
    </svg>
  );
}

/** 8 — Edat tümleci ve öge bölünmezliği ilkesi. */
export function PostpositionObjectAndIndivisibleDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Edat tümleci ve öge bölünmezliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Kalemle yazdı. → EDAT TÜMLECİ
        </text>
      </g>
      <text x="130" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">edatla kurulmuş (araç): &quot;ne ile?&quot;</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;kırmızı arabayı&quot; → TEK öge
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tamlama birden çok sözcükten oluşur ama BÖLÜNMEZ</text>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>vurgu kuralı: yükleme en yakın öge vurgulanır</text>
    </svg>
  );
}

/** 9 — Ara söz/açıklama öge sayılmaz tuzağı. */
export function AsideNotElementTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ara söz öge tuzağı">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;Ali, yani en yakın arkadaşım, geldi.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="38" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;yani en yakın arkadaşım&quot; → ÖGE DEĞİL
        </text>
      </g>
      <text x="130" y="54" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">virgülle ayrılan ara söz/açıklama, cümle dışı unsurdur</text>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="84" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          gerçek özne: &quot;Ali&quot; — yüklem: &quot;geldi&quot;
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ara sözü çıkarınca cümlenin öge yapısı değişmez</text>
    </svg>
  );
}

/** 10 — Genel öge analizi: bir cümlede tüm ögeler sırayla. */
export function FinalSentenceElementsWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel öge analizi worked örnek">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="14" textAnchor="middle" className="fill-current text-xs">&quot;Öğrenciler dün okula kitaplarını hızlıca götürdü.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>götürdü → YÜKLEM</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>öğrenciler → ÖZNE</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>kitaplarını → NESNE</text>
        <text x="195" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>okula → DOLAYLI T.</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="70" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>dün → ZARF T. (zaman)</text>
        <text x="195" y="70" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>hızlıca → ZARF T. (durum)</text>
      </g>
      <line x1="20" y1="82" x2="240" y2="82" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="102" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>her öge YÜKLEME sorulan sorudan bulunur</text>
      <text x="130" y="116" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sıra: yüklem → özne → nesne → dolaylı t. → zarf t.</text>
    </svg>
  );
}
