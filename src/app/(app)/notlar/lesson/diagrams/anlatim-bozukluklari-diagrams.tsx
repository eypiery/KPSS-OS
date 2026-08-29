import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/**
 * TRK-13 Anlatım Bozuklukları için elle çizilmiş, öğretici SVG şemalar.
 * Sprint direktifi: yanlış cümle → sorun → doğrusu → neden akışı izlenir.
 */

/** 1 — İki ana bozukluk grubu ve ayırıcı test. */
export function TwoErrorGroupsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="İki ana bozukluk grubu">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ANLATIM BOZUKLUĞU — İKİ GRUP</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>ANLAMA DAYALI</text>
        <text x="65" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">sözcük çıkarınca düzelir</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="36" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_DANGER }}>YAPIYA DAYALI</text>
        <text x="195" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">öge/ek ekleyince düzelir</text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>ayırıcı test: düzeltme sözcük mü öge/ek mi ister?</text>
    </svg>
  );
}

/** 2 — Gereksiz sözcük kullanımı: yanlış → sorun → doğrusu. */
export function RedundantWordDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Gereksiz sözcük kullanımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Yaklaşık 5 kadar öğrenci geldi.&quot;
        </text>
      </g>
      <text x="130" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun: &quot;yaklaşık&quot; ve &quot;kadar&quot; AYNI işi görüyor</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Yaklaşık 5 öğrenci geldi.&quot;
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: ikisinden biri fazladan (gereksiz sözcük)</text>
      <text x="130" y="96" textAnchor="middle" className="text-[9px]" style={{ fill: TEACH_PRIMARY }}>diğer örnekler: geri iade etmek, art arda sıralamak</text>
    </svg>
  );
}

/** 3 — Gereksiz sözcük vs anlamca çelişki. */
export function RedundantVsContradictionTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Gereksiz sözcük ve çelişki farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Geri iade etti.&quot; → GEREKSİZ SÖZCÜK
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;iade&quot; zaten &quot;geri verme&quot; demek — EŞ anlam tekrarı</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="66" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Kesinlikle sanıyorum.&quot; → ÇELİŞKİ
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;kesinlikle&quot; (kesin) ve &quot;sanıyorum&quot; (belirsiz) — ZIT anlam birlikte</text>
      <text x="130" y="96" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>eş anlam tekrarı ≠ zıt anlam birlikteliği</text>
    </svg>
  );
}

/** 4 — Anlam belirsizliği: özne belirsizliği. */
export function AmbiguityDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Anlam belirsizliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ayşe annesini çok özlediğini söyledi.&quot;
        </text>
      </g>
      <text x="130" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun: özleyen Ayşe mi, annesi mi — BELİRSİZ</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Ayşe, annesinin kendisini çok özlediğini söyledi.&quot;
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: iyelik/özne açıkça belirtilmiş</text>
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>belirsizlik: cümle BİRDEN FAZLA yoruma açık</text>
    </svg>
  );
}

/** 5 — Keşif: mantık/sıralama hatası. */
export function LogicOrderDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Mantık ve sıralama hatası keşfi">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="16" textAnchor="middle" className="fill-current text-sm">&quot;Ölen ve yaralananların sayısı arttı.&quot; — gerçekte önce ne olur?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="38" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          önce YARALANMA, sonra ÖLÜM gerçekleşir
        </text>
      </g>
      <text x="130" y="52" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ama cümle &quot;ölen&quot;i önce sayıyor — sıralama TERS</text>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Yaralanan ve ölenlerin sayısı arttı.&quot;
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: olay sırası gerçek zamana uymalı</text>
    </svg>
  );
}

/** 6 — Anlam belirsizliği vs mantık hatası. */
export function AmbiguityVsLogicTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Belirsizlik ve mantık hatası farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Annesini özlediğini söyledi.&quot; → BELİRSİZLİK
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">birden çok YORUMA açık (kim özledi?)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ölen ve yaralananlar&quot; → MANTIK HATASI
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TEK bir gerçeklik var ama sıralaması yanlış</text>
    </svg>
  );
}

/** 7 — Özne-yüklem uyumsuzluğu: kişi/sayı uyumu. */
export function SubjectPredicateAgreementDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Özne yüklem uyumsuzluğu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Ben ve sen bu işi çözeceğim.&quot;
        </text>
      </g>
      <text x="130" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun: özne &quot;biz&quot; ama yüklem TEKİL (-eceğim)</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Ben ve sen bu işi çözeceğiz.&quot;
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: ben+sen = biz, yüklem çoğul 1. kişi almalı</text>
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>kural: ben+sen / o+ben → her zaman &quot;biz&quot;</text>
    </svg>
  );
}

/** 8 — Nesne/tümleç eksikliği: ortak öge farklı çatı ister. */
export function MissingObjectComplementDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Nesne tümleç eksikliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Kardeşini sevmiş ve saygı duymuştu.&quot;
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun: &quot;sevmek&quot; -i (nesne), &quot;saygı duymak&quot; -e (dolaylı t.) ister</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="66" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Kardeşini sevmiş ve ona saygı duymuştu.&quot;
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: ikinci yükleme kendi ögesi (ona) eklendi</text>
      <text x="130" y="100" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>ortak öge HER İKİ yükleme de uymalı</text>
    </svg>
  );
}

/** 9 — Özne-yüklem uyumu vs öge eksikliği. */
export function AgreementVsMissingElementTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Özne yüklem uyumu ve öge eksikliği farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Ben ve sen gideceğim.&quot; → ÖZNE-YÜKLEM UYUMU
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun KİŞİ/SAYIDA (tekil yüklem, çoğul özne)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Sevmiş ve saygı duymuştu.&quot; → ÖGE EKSİKLİĞİ
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun ÇATIDA (ortak öge iki farklı ek ister)</text>
    </svg>
  );
}

/** 10 — Ek/yüklem eksikliği ve çatı uyuşmazlığı. */
export function MissingSuffixAndVoiceMismatchDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Ek ve yüklem eksikliği">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Türkçeyi seviyor ve önem veriyorum.&quot;
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="34" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sorun: &quot;sevmek&quot; -i, &quot;önem vermek&quot; -e ister; tek &quot;Türkçeyi&quot; ikisine uymaz</text>
      <line x1="20" y1="44" x2="240" y2="44" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;Türkçeyi seviyor ve ona önem veriyorum.&quot;
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden: eksik ek (-e) tamamlandı</text>
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>aynı mantık tamlama ve çatı uyuşmazlığında da geçerlidir</text>
    </svg>
  );
}

/** 11 — Genel bozukluk tespiti: worked example. */
export function FinalErrorDetectionWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel bozukluk tespiti worked örnek">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="16" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;O, arkadaşlarını sevmiş ve saygı duymuştu, üstelik de yaklaşık 10 kadar hediye almıştı.&quot;
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">1) sevmiş/saygı duymuş → öge eksikliği (farklı ek ister)</text>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">2) yaklaşık...kadar → gereksiz sözcük (anlama dayalı)</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          doğrusu: &quot;...sevmiş ve onlara saygı duymuştu, üstelik yaklaşık 10 hediye almıştı.&quot;
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bir cümlede BİRDEN FAZLA bozukluk türü bir arada olabilir</text>
      <text x="130" y="114" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>her biri ayrı ayrı ögelere/sözcüklere bakılarak bulunur</text>
    </svg>
  );
}
