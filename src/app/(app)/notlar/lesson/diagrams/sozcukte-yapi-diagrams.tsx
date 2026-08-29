import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-08 Sözcükte Yapı için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Kök ve gövde: gözlük → göz (kök) + lük (yapım eki) = gövde. */
export function RootStemDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök ve gövde ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-xl font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>göz</tspan><tspan style={{ fill: TEACH_WARNING }}>lük</tspan>
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="50" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>KÖK (bölünemez)</text>
        <text x="180" y="50" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>YAPIM EKİ</text>
      </g>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="80" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>göz + lük = GÖVDE (yeni ek alabilir)</text>
    </svg>
  );
}

/** 2 — Kök türü vs sözcük türü: sesteş kök ve tür karışıklığı. */
export function RootTypeVsWordTypeTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kök türü ve sözcük türü farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;yüz&quot; kökü: hem İSİM (surat) hem FİİL (yüzmek)
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sesteş (ortak) kök — bağlam belirler</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          göz (İSİM kökü) → gözle- (FİİL sözcük)
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kökün türü, TÜRETİLEN sözcüğün türüyle AYNI olmak zorunda değil</text>
    </svg>
  );
}

/** 3 — Yapım eki: göz→gözlük, anlam/tür değiştirir, yeni sözcük türetir. */
export function DerivationalSuffixDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Yapım eki türetme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="35" textAnchor="middle" className="text-lg font-semibold">göz</text>
        <text x="130" y="35" textAnchor="middle" className="fill-current text-lg">→</text>
        <text x="195" y="35" textAnchor="middle" className="text-lg font-semibold">
          göz<tspan style={{ fill: TEACH_WARNING }}>lük</tspan>
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;organ&quot; anlamından &quot;eşya&quot; anlamına — TAMAMEN yeni sözcük</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>YAPIM EKİ: anlam/tür DEĞİŞTİRİR, türetir</text>
    </svg>
  );
}

/** 4 — Çekim eki: göz→gözler/gözde, anlam/tür değişmez, görev verir. */
export function InflectionalSuffixDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Çekim eki görev verme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="35" textAnchor="middle" className="text-lg font-semibold">göz</text>
        <text x="130" y="35" textAnchor="middle" className="fill-current text-lg">→</text>
        <text x="195" y="35" textAnchor="middle" className="text-lg font-semibold">
          göz<tspan style={{ fill: TEACH_SUCCESS }}>ler</tspan>
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hâlâ &quot;göz&quot; anlamında, yalnız SAYI bilgisi eklendi</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>ÇEKİM EKİ: anlam/tür DEĞİŞMEZ, görev/ilişki verir</text>
    </svg>
  );
}

/** 5 — Yapım eki vs çekim eki: -lık türetir, -lar çoğul verir. */
export function DerivationalVsInflectionalTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yapım ve çekim eki karşılaştırması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          kitap<tspan style={{ fill: TEACH_WARNING }}>lık</tspan> — YENİ sözcük (raf) → YAPIM
        </text>
      </g>
      <line x1="20" y1="34" x2="240" y2="34" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="56" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          kitap<tspan style={{ fill: TEACH_WARNING }}>lar</tspan> — hâlâ &quot;kitap&quot;, ÇOĞUL → ÇEKİM
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikisi de &quot;-l..&quot; ile başlıyor gibi görünse de işlevleri TAMAMEN farklı</text>
      <text x="130" y="94" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>yapı belirlerken yalnız yapım ekine bakılır</text>
    </svg>
  );
}

/** 6 — Ek sırası: KÖK + YAPIM + ÇEKİM. */
export function SuffixOrderDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Ek sırası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="35" textAnchor="middle" className="text-lg font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>göz</tspan><tspan style={{ fill: TEACH_WARNING }}>lük</tspan><tspan style={{ fill: TEACH_WARNING }}>çü</tspan><tspan style={{ fill: TEACH_SUCCESS }}>ler</tspan>
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="55" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>KÖK</text>
        <text x="160" y="55" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>YAPIM EKLERİ</text>
        <text x="225" y="55" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>ÇEKİM</text>
      </g>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>sıra: KÖK → YAPIM EKİ(leri) → ÇEKİM EKİ</text>
    </svg>
  );
}

/** 7 — Sözcük yapısı sınıflandırması: basit, türemiş, birleşik. */
export function WordStructureClassificationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sözcük yapısı sınıflandırması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>BASİT</text>
        <text x="65" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kitaplar, evde</text>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>TÜREMİŞ</text>
        <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">gözlük, sevgi</text>
      </g>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>BİRLEŞİK</text>
        <text x="130" y="87" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hanımeli, biçerdöver (2+ sözcük)</text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ayrım YALNIZ yapım ekine göre yapılır (basit vs türemiş)</text>
    </svg>
  );
}

/** 8 — Basit sözcük tuzağı: çok çekim eki almış ama yapım eki yok. */
export function BasicWordTrapWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Basit sözcük tuzağı worked örnek">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">&quot;evlerimizden&quot; — kaç ek var, yapısı ne?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-lg font-semibold">
          <tspan style={{ fill: TEACH_PRIMARY }}>ev</tspan><tspan style={{ fill: TEACH_SUCCESS }}>ler</tspan><tspan style={{ fill: TEACH_SUCCESS }}>imiz</tspan><tspan style={{ fill: TEACH_SUCCESS }}>den</tspan>
        </text>
      </g>
      <text x="130" y="60" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">3 ek de ÇEKİM eki (çoğul+iyelik+hâl), YAPIM eki YOK</text>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="90" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>çok ek almış ama hâlâ BASİT sözcük!</text>
    </svg>
  );
}

/** 9 — Birleşik sözcük vs tamlama: bitişik anlam kayması vs ayrı tamlama. */
export function CompoundVsPhraseTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Birleşik sözcük ve tamlama farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          hanımeli (bir ÇİÇEK) → BİRLEŞİK SÖZCÜK
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">anlam kaymış, bitişik yazılır, TEK kavram</text>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          güzel ev → TAMLAMA (İKİ ayrı sözcük)
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">anlam kayması yok, her sözcük kendi anlamını korur</text>
    </svg>
  );
}
