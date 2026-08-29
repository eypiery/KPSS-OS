import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-05 Osmanlı Kültür ve Uygarlığı için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Divan-ı Hümayun ve üyeleri. */
export function DivanHumayunDiagram() {
  return (
    <svg viewBox="0 0 260 115" className="h-auto w-full max-w-sm text-foreground" aria-label="Divan-ı Hümayun ve üyeleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="16" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Divan-ı Hümayun
        </text>
      </g>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">başkan: önce Padişah, sonra Sadrazam</text>
      <line x1="20" y1="40" x2="240" y2="40" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="58" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Sadrazam</text>
        <text x="195" y="58" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Kazasker</text>
      </g>
      <text x="65" y="70" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">padişah vekili</text>
      <text x="195" y="70" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">asker-hukuk davaları</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="88" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Defterdar</text>
        <text x="195" y="88" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Nişancı</text>
      </g>
      <text x="65" y="100" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">maliye-hazine</text>
      <text x="195" y="100" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">tuğra-tapu</text>
      <text x="130" y="112" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">+ Kaptan-ı Derya (donanma)</text>
    </svg>
  );
}

/** 2 — Kazasker vs Şeyhülislam: Divan üyesi mi? */
export function KazaskerVsSeyhulislamTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kazasker ve Şeyhülislam farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kazasker → DİVAN ÜYESİ
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">askerî ve hukuk-eğitim davalarına bakar</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Şeyhülislam → DİVAN ÜYESİ DEĞİL
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">fetva verir, yalnızca DANIŞILIR</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ikisi de dinî-hukuki ama yetkisi farklı</text>
    </svg>
  );
}

/** 3 — Taşra yönetimi hiyerarşisi. */
export function ProvincialAdminHierarchyDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Taşra yönetimi hiyerarşisi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">TAŞRA YÖNETİMİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="40" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Eyalet</text>
        <text x="40" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Beylerbeyi</text>
      </g>
      <text x="80" y="38" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="115" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Sancak</text>
        <text x="115" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Sancak Beyi</text>
      </g>
      <text x="150" y="38" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="185" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_WARNING }}>Kaza</text>
        <text x="185" y="46" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Kadı</text>
      </g>
      <text x="215" y="38" textAnchor="middle" className="fill-current text-[10px]">→</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="240" y="34" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_DANGER }}>Köy</text>
      </g>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="78" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>Kadı: adalet + belediye + yerel yönetim</text>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">tek görevli değil, üç görevi bir arada yürütür</text>
    </svg>
  );
}

/** 4 — Ordu yapısı: Kapıkulu vs Eyalet Askerleri. */
export function ArmyStructureDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Ordu yapısı Kapıkulu ve Eyalet Askerleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ORDU YAPISI</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Kapıkulu Askerleri</text>
        <text x="65" y="48" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Yeniçeri, Cebeci, Topçu, Sipahi</text>
        <text x="65" y="60" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">devşirme, merkezde</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="34" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Eyalet Askerleri</text>
        <text x="195" y="48" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">Tımarlı Sipahi</text>
        <text x="195" y="60" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">toprak karşılığı, taşrada</text>
      </g>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">donanma: Kaptan-ı Derya komutasında</text>
      <text x="130" y="102" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>devşirme: Hristiyan çocuklarının eğitilip Kapıkulu&apos;na alınması</text>
    </svg>
  );
}

/** 5 — Kapıkulu (maaşlı) vs Tımarlı Sipahi (maaşsız) karışıklığı. */
export function KapikuluVsTimarliTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kapıkulu ve Tımarlı Sipahi maaş farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kapıkulu → MAAŞLI
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">devletin hazinesinden ücret alır</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Tımarlı Sipahi → MAAŞSIZ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">toprak gelirinden kendini besler</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>&quot;maaşlı&quot; demek yalnızca Kapıkulu için doğrudur</text>
    </svg>
  );
}

/** 6 — Discovery: Tımar sisteminin zinciri. */
export function TimarSystemChainDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Tımar sisteminin zinciri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Sipahi maaş almadan nasıl asker besler?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          toprak (tımar) geliri sipahiye verilir
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <text x="65" y="64" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>asker beslenir</text>
      <text x="195" y="64" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>üretim sürer</text>
      <text x="130" y="78" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>güvenlik sağlanır</text>
      <line x1="20" y1="88" x2="240" y2="88" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="106" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
        bozulursa: asker, üretim, güvenlik BİRLİKTE zayıflar
      </text>
      <text x="130" y="118" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Osmanlı&apos;nın gerilemesinde etkili bir zincir</text>
    </svg>
  );
}

/** 7 — Toprak sistemi hiyerarşisi: Has > Zeamet > Tımar. */
export function LandSystemHierarchyDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Toprak sistemi Has Zeamet Tımar">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">DİRLİK TOPRAKLARI — GELİRE GÖRE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="50" y="40" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_DANGER }}>HAS</text>
        <text x="50" y="52" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">en yüksek</text>
      </g>
      <text x="90" y="42" textAnchor="middle" className="fill-current text-[10px]">&gt;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_WARNING }}>ZEAMET</text>
        <text x="130" y="52" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">orta</text>
      </g>
      <text x="170" y="42" textAnchor="middle" className="fill-current text-[10px]">&gt;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="210" y="40" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_SUCCESS }}>TIMAR</text>
        <text x="210" y="52" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">en küçük</text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="78" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Has: üst yöneticiler — Tımar: sipahi</text>
      <text x="130" y="90" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>çoğunluk miri (devlet) arazidir</text>
    </svg>
  );
}

/** 8 — Nişancı vs Defterdar görev karışıklığı. */
export function NisanciVsDefterdarTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Nişancı ve Defterdar görev farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Nişancı → tapu-kadastro + tuğra
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">fermanlara padişah imzasını (tuğra) çeker</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Defterdar → maliye + hazine
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">devletin gelir-gider işlerini yürütür</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>biri belge/toprak kaydı, diğeri para işidir</text>
    </svg>
  );
}

/** 9 — Eğitim ve hukuk: Medrese vs Enderun; Şer'i-Örfi hukuk. */
export function EducationAndLawDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Eğitim ve hukuk">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">EĞİTİM</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="32" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>Medrese</text>
        <text x="65" y="44" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">temel eğitim kurumu</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="32" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>Enderun</text>
        <text x="195" y="44" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">saray/yönetici okulu</text>
      </g>
      <line x1="20" y1="54" x2="240" y2="54" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="68" textAnchor="middle" className="fill-current text-xs text-muted-foreground">HUKUK</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="86" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>Şer&apos;i hukuk</text>
        <text x="195" y="86" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>Örfi hukuk</text>
      </g>
      <text x="65" y="98" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">dinî</text>
      <text x="195" y="98" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">padişah kanunu</text>
    </svg>
  );
}

/** 10 — Ekonomi ve millet sistemi. */
export function EconomyAndMilletSystemDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Ekonomi ve millet sistemi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">EKONOMİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="32" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>lonca (esnaf)</text>
        <text x="195" y="32" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>narh (fiyat denetimi)</text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">İpek ve Baharat yolları — tarım esas</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="76" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          Millet Sistemi: gayrimüslimler dinî topluluk hâlinde
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">iç işlerinde serbest</text>
    </svg>
  );
}

/** 11 — Millet sistemi vs eşit vatandaşlık karışıklığı. */
export function MilletSystemVsEqualCitizenshipTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Millet sistemi ve eşit vatandaşlık farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Millet Sistemi → İÇ İŞLERİNDE serbestlik
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">klasik Osmanlı düzeni, EŞİTLİK değil</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Eşit Vatandaşlık → Tanzimat/Islahat ile gelir
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çok daha sonraki bir dönem (bkz. TAR-07)</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>serbestlik ≠ eşitlik — iki farklı kavram</text>
    </svg>
  );
}

/** 12 — Genel kurum-görev eşleştirme testi. */
export function FinalInstitutionMatchingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 115" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel kurum görev eşleştirme testi" >
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">Kurumları görevleriyle eşleştir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Defterdar → maliye</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Nişancı → tuğra</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Kazasker → dava</text>
        <text x="195" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Kadı → yerel yönetim</text>
      </g>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="82" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>Kapıkulu (maaşlı) vs Tımarlı Sipahi (topraklı)</text>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Has &gt; Zeamet &gt; Tımar — gelir sıralaması</text>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>her kurum TEK bir göreve karşılık gelir</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): bu konu KRONOLOJİK
 * değil KURUMSALDIR — bu yüzden zaman çizelgesi yerine tüm devlet yapısını
 * tek bakışta gösteren bir ORGANİZASYON ŞEMASI kullanılır (Tarih'in yapısal
 * anlatım biçimi). 30 saniyede tüm kurum hiyerarşisi görülür.
 */
export function StateStructureMasterDiagram() {
  return (
    <svg viewBox="0 0 560 190" className="h-auto w-full text-foreground" aria-label="Osmanlı devlet ve toplum yapısı genel organizasyon şeması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="280" y="16" textAnchor="middle" className="text-[10px] font-semibold" style={{ fill: TEACH_PRIMARY }}>PADİŞAH</text>
      </g>
      <line x1="280" y1="20" x2="280" y2="32" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />
      <line x1="70" y1="32" x2="490" y2="32" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />
      <line x1="70" y1="32" x2="70" y2="42" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />
      <line x1="210" y1="32" x2="210" y2="42" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />
      <line x1="350" y1="32" x2="350" y2="42" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />
      <line x1="490" y1="32" x2="490" y2="42" stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />

      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="52" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_SUCCESS }}>DİVAN</text>
        <text x="70" y="64" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Sadrazam/Kazasker</text>
        <text x="70" y="74" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Defterdar/Nişancı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="210" y="52" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_WARNING }}>TAŞRA</text>
        <text x="210" y="64" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Eyalet→Sancak</text>
        <text x="210" y="74" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">→Kaza (Kadı)→Köy</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="350" y="52" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_DANGER }}>ORDU</text>
        <text x="350" y="64" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Kapıkulu (maaşlı)</text>
        <text x="350" y="74" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Tımarlı (topraklı)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="490" y="52" textAnchor="middle" className="text-[8px] font-semibold" style={{ fill: TEACH_PRIMARY }}>TOPRAK</text>
        <text x="490" y="64" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Has&gt;Zeamet</text>
        <text x="490" y="74" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">&gt;Tımar</text>
      </g>

      <line x1="70" y1="84" x2="70" y2="94" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <line x1="210" y1="84" x2="210" y2="94" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <line x1="350" y1="84" x2="350" y2="94" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <line x1="490" y1="84" x2="490" y2="94" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />

      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="104" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Şeyhülislam</text>
        <text x="70" y="113" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">(üye değil, fetva)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="210" y="104" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Millet Sistemi</text>
        <text x="210" y="113" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">(iç işi serbest)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="350" y="104" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Devşirme</text>
        <text x="350" y="113" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">(Kapıkulu kaynağı)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="490" y="104" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">Medrese/Enderun</text>
        <text x="490" y="113" textAnchor="middle" className="fill-current text-[6px] text-muted-foreground">(eğitim)</text>
      </g>

      <line x1="20" y1="130" x2="540" y2="130" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <text x="280" y="150" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
        her kurum TEK bir göreve karşılık gelir — ezber değil eşleştirme
      </text>
      <text x="280" y="168" textAnchor="middle" className="fill-current text-[8px] text-muted-foreground">
        (bu konu kronolojik değil kurumsaldır: yapı, tarih sırası değil)
      </text>
    </svg>
  );
}
