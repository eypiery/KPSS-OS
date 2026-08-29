import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-05 Ses Bilgisi için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Ünlü sınıflandırması: kalın/ince, düz/yuvarlak, geniş/dar üç eksen. */
export function VowelClassificationDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Ünlü sınıflandırması">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>KALIN: a, ı, o, u</text>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>İNCE: e, i, ö, ü</text>
      </g>
      <line x1="20" y1="38" x2="240" y2="38" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="58" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>DÜZ: a, e, ı, i</text>
        <text x="195" y="58" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>YUVARLAK: o, ö, u, ü</text>
      </g>
      <line x1="20" y1="71" x2="240" y2="71" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="91" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>GENİŞ: a, e, o, ö</text>
        <text x="195" y="91" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>DAR: ı, i, u, ü</text>
      </g>
      <text x="130" y="105" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her ünlü bu üç eksende bir yere düşer</text>
    </svg>
  );
}

/** 2 — Büyük ünlü uyumu: "kalemler" (tümü ince, uyar) vs "kitap" (karışık, uymaz). */
export function BigVowelHarmonyDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Büyük ünlü uyumu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-base font-semibold">
          k<tspan style={{ fill: TEACH_WARNING }}>a</tspan>l<tspan style={{ fill: TEACH_WARNING }}>e</tspan>ml<tspan style={{ fill: TEACH_WARNING }}>e</tspan>r
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>tüm ünlüler İNCE → UYAR</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-base font-semibold">
          k<tspan style={{ fill: TEACH_PRIMARY }}>i</tspan>t<tspan style={{ fill: TEACH_WARNING }}>a</tspan>p
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>ince (i) + kalın (a) karışık → UYMAZ</text>
    </svg>
  );
}

/** 3 — Büyük ünlü uyumu istisnaları: Türkçe olsa da uymayan kelimeler. */
export function BigVowelHarmonyExceptionDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Büyük ünlü uyumu istisnaları">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">anne, kardeş, elma — Türkçe ama UYMAZ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="45" textAnchor="middle" className="text-sm font-semibold">
          <tspan style={{ fill: TEACH_WARNING }}>a</tspan>nn<tspan style={{ fill: TEACH_PRIMARY }}>e</tspan>
        </text>
        <text x="195" y="45" textAnchor="middle" className="text-sm font-semibold">
          k<tspan style={{ fill: TEACH_WARNING }}>a</tspan>rd<tspan style={{ fill: TEACH_PRIMARY }}>e</tspan>ş
        </text>
      </g>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_DANGER }}>&quot;her Türkçe kelime uyar&quot; genellemesi YANLIŞ</text>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bazı temel kelimeler tarihsel nedenlerle istisnadır</text>
    </svg>
  );
}

/** 4 — Küçük ünlü uyumu: "kolluk" (o→u, uyar). */
export function SmallVowelHarmonyDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Küçük ünlü uyumu">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="30" textAnchor="middle" className="text-base font-semibold">
          k<tspan style={{ fill: TEACH_WARNING }}>o</tspan>ll<tspan style={{ fill: TEACH_SUCCESS }}>u</tspan>k
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yuvarlak (o) sonrası dar-yuvarlak (u) geldi</text>
      <line x1="20" y1="58" x2="240" y2="58" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="78" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_SUCCESS }}>düzlük-yuvarlaklık uyumuna UYAR</text>
    </svg>
  );
}

/** 5 — Ünsüz yumuşaması: kitap → kitabı, p→b dönüşümü adım adım. */
export function ConsonantSofteningDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ünsüz yumuşaması dönüşümü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="35" textAnchor="middle" className="text-lg font-semibold">
          kita<tspan style={{ fill: TEACH_DANGER }}>p</tspan>
        </text>
        <text x="130" y="35" textAnchor="middle" className="fill-current text-lg">→</text>
        <text x="195" y="35" textAnchor="middle" className="text-lg font-semibold">
          kita<tspan style={{ fill: TEACH_SUCCESS }}>b</tspan>ı
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ünlüyle başlayan ek (-ı) gelince p → b olur</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>p,ç,t,k → b,c,d,g/ğ (ÜNSÜZ YUMUŞAMASI)</text>
    </svg>
  );
}

/** 6 — Yumuşama vs benzeşme: kelime içi ses değişir vs ekin sesi değişir. */
export function SofteningVsAssimilationTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Yumuşama ve benzeşme farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold">
          kita<tspan style={{ fill: TEACH_DANGER }}>p</tspan> → kita<tspan style={{ fill: TEACH_SUCCESS }}>b</tspan>ı
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">YUMUŞAMA: KELİMENİN kendi sesi değişir (p→b)</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold">
          kitap+<tspan style={{ fill: TEACH_DANGER }}>d</tspan>e → kitap<tspan style={{ fill: TEACH_WARNING }}>t</tspan>a
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">BENZEŞME: EKİN sesi değişir (d→t), kelime SABİT kalır</text>
      <text x="130" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>yön TERSİDİR — biri kelimede, biri ekte değişir</text>
    </svg>
  );
}

/** 7 — Ünsüz benzeşmesi (sertleşmesi): kitap+de → kitapta, d→t. */
export function ConsonantAssimilationDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Ünsüz benzeşmesi dönüşümü">
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="35" textAnchor="middle" className="text-lg font-semibold">
          kitap+<tspan style={{ fill: TEACH_DANGER }}>d</tspan>e
        </text>
        <text x="140" y="35" textAnchor="middle" className="fill-current text-lg">→</text>
        <text x="200" y="35" textAnchor="middle" className="text-lg font-semibold">
          kitap<tspan style={{ fill: TEACH_SUCCESS }}>t</tspan>a
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sert ünsüzle (p) biten kelimeye c/d/g&apos;li ek gelince ek sertleşir</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>c→ç, d→t, g→k (ÜNSÜZ BENZEŞMESİ/SERTLEŞMESİ)</text>
    </svg>
  );
}

/** 8 — Yumuşama istisnası: at→atı (yumuşamaz) ve özel ad tuzağı. */
export function SofteningExceptionWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Yumuşama istisnası ve özel ad tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          at → atı (YUMUŞAMAZ, at → adı DEĞİL)
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bazı tek heceli kelimeler yumuşamaya uğramaz</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Zonguldak&apos;a (KONUŞMADA yumuşar, YAZIDA gösterilmez)
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özel adlarda yazım kuralı sesi değil biçimi korur</text>
      <text x="130" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>&quot;her p,ç,t,k yumuşar&quot; genellemesi YANLIŞ</text>
    </svg>
  );
}

/** 9 — Ünlü/ünsüz düşmesi ve türemesi: dört mini örnek. */
export function VowelConsonantDropAdditionDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Ünlü ünsüz düşmesi ve türemesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="22" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>ağız→ağzı</text>
        <text x="65" y="36" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ÜNLÜ düşmesi</text>
        <text x="195" y="22" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>küçük→küçücük</text>
        <text x="195" y="36" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ÜNSÜZ düşmesi (k)</text>
      </g>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="68" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>bir→biricik</text>
        <text x="65" y="82" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ÜNLÜ türemesi</text>
        <text x="195" y="68" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>af→affetmek</text>
        <text x="195" y="82" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ÜNSÜZ türemesi</text>
      </g>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">düşen ünlü mü ünsüz mü — bu ayrım soruyu çözer</text>
    </svg>
  );
}

/** 10 — Kaynaştırma ünsüzleri ve ulama: kelime içi ek vs kelimeler arası okuma. */
export function LinkingConsonantElisionDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Kaynaştırma ünsüzü ve ulama farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold">
          araba<tspan style={{ fill: TEACH_PRIMARY }}>s</tspan>ı, kapı<tspan style={{ fill: TEACH_PRIMARY }}>n</tspan>ın
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">KAYNAŞTIRMA: TEK kelime içinde, iki ünlü arasına girer (y,ş,s,n)</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;gel arkadaşım&quot; → &quot;gel-arkadaşım&quot; (birleşerek okunur)
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ULAMA: İKİ AYRI kelime arasında, YAZIDA gösterilmez</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>kaynaştırma tek kelime içi, ulama kelimeler arasıdır</text>
    </svg>
  );
}
