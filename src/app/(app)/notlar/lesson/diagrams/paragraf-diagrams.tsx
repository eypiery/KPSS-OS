import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-03 Paragraf için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Konu vs ana düşünce: genel çerçeve vs yargısal ileti. */
export function TopicVsMainIdeaDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Konu ve ana düşünce farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          KONU: &quot;şehir hayatı&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ne hakkında? (GENEL çerçeve)</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          ANA DÜŞÜNCE: &quot;şehir hayatı insanı yalnızlaştırır&quot;
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ne demek istiyor? (YARGI/ileti)</text>
      <text x="130" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>konu genel, ana düşünce yargısaldır</text>
    </svg>
  );
}

/** 2 — Konu-ana düşünce karışıklığı: aynı konudan farklı ana düşünceler çıkabilir. */
export function TopicMainIdeaTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Konu ana düşünce karıştırma tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">Aynı KONU: &quot;teknoloji&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>Paragraf A ana düşüncesi: &quot;teknoloji hayatı kolaylaştırır&quot;</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="62" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>Paragraf B ana düşüncesi: &quot;teknoloji bağımlılık yaratır&quot;</text>
      </g>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="92" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>konu aynı olsa da ana düşünce TAMAMEN FARKLI olabilir</text>
    </svg>
  );
}

/** 3 — Başlık ve yardımcı düşünce: ana düşünce merkez, destekleyiciler etrafında. */
export function TitleSupportingIdeaDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Başlık ve yardımcı düşünce ilişkisi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">BAŞLIK: en kısa özet</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="70" y="24" width="120" height="26" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="130" y="41" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>ANA DÜŞÜNCE</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="60" y="75" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>yardımcı düşünce 1</text>
        <text x="200" y="75" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>yardımcı düşünce 2</text>
        <line x1="90" y1="55" x2="70" y2="68" stroke={TEACH_SUCCESS} strokeWidth="1" />
        <line x1="170" y1="55" x2="200" y2="68" stroke={TEACH_SUCCESS} strokeWidth="1" />
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yardımcı düşünceler ana düşünceyi DESTEKLEYEN ayrıntılardır</text>
    </svg>
  );
}

/** 4 — "Değinilmemiştir" sorusu: 4 şıktan 3'ü metinde, 1'i yok. */
export function UnmentionedWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Değinilmemiştir sorusu">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">Metinde: A, B, C bilgileri var</text>
      <g className={HOVER_HIGHLIGHT}>
        {["A", "B", "C"].map((t, i) => (
          <g key={t}>
            <circle cx={55 + i * 60} cy="40" r="14" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
            <text x={55 + i * 60} y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>{t}</text>
          </g>
        ))}
        <circle cx="235" cy="40" r="14" fill="none" stroke={TEACH_DANGER} strokeWidth="1.5" />
        <text x="235" y="45" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>D</text>
      </g>
      <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>D metinde YOK → cevap D</text>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğruluk değil, METİNDE GEÇME esastır</text>
    </svg>
  );
}

/** 5 — Paragraf yapısı: giriş-gelişme-sonuç akışı. */
export function ParagraphStructureDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Paragraf yapısı">
      <g className={HOVER_HIGHLIGHT}>
        {["GİRİŞ", "GELİŞME", "SONUÇ"].map((t, i) => (
          <text key={t} x={45 + i * 85} y="30" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="1" />
      {[75, 165].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="45" y="65" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bağımsız cümle</text>
      <text x="130" y="65" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">örnek/açıklama</text>
      <text x="215" y="65" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özet/bağlama</text>
    </svg>
  );
}

/** 6 — Giriş cümlesini tanıma: bağlaçsız cümle vs bağlı (zamirli) cümle. */
export function IntroSentenceRecognitionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Giriş cümlesini tanıma">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Türkiye&apos;de kış turizmi son yıllarda gelişti.&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bağımsız, bağlaçsız → GİRİŞ olabilir</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Bu durum, ekonomiye de katkı sağlıyor.&quot;
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;bu&quot; ile başlıyor → ÖNCESİNE BAĞLI, giriş OLAMAZ</text>
    </svg>
  );
}

/** 7 — Cümlelerden paragraf oluşturma: sıralama worked example. */
export function SentenceOrderingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Cümle sıralama worked örnek">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>II) Bu sonuç, herkesi şaşırttı.</text>
        <text x="130" y="38" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>I) Takım, finalde beklenmedik bir gol yedi.</text>
        <text x="130" y="56" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>III) Ancak oyuncular yılmadı.</text>
      </g>
      <line x1="20" y1="66" x2="240" y2="66" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="86" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>Doğru sıra: I → II → III</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="102" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">I bağımsız (giriş); II &quot;bu&quot; ile I&apos;e bağlı; III &quot;ancak&quot; ile II&apos;ye bağlı</text>
    </svg>
  );
}

/** 8 — Akışı bozan cümle ve ikiye bölme: konudan kopma noktası. */
export function FlowBreakingSplitDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Akışı bozan cümle ve ikiye bölme">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>1-2-3. cümle</text>
        <text x="70" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">konu: kitap okuma</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>4. cümle</text>
        <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">konu: sinema (KOPUK)</text>
      </g>
      <line x1="130" y1="15" x2="130" y2="50" stroke={TEACH_DANGER} strokeWidth="1.5" strokeDasharray="3 2" />
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="80" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>akışı bozan cümle: 4. cümle ELENİR</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikiye bölme sorusunda ise TAM BU noktadan paragraf ikiye ayrılır</text>
    </svg>
  );
}

/** 9 — Akışı bozan cümle tuzağı: "yanlış" değil "konu dışı" testi. */
export function FlowBreakingTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Akışı bozan cümle tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Bu cümle yanlış bilgi mi veriyor?&quot; YANLIŞ SORU
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğru bir bilgi de akışı bozabilir</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Bu cümle KONU DIŞI mı?&quot; DOĞRU SORU
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ölçüt doğruluk değil, konu bütünlüğüdür</text>
    </svg>
  );
}

/** 10 — Anlatım biçimleri: açıklama, tartışma, betimleme, öyküleme. */
export function NarrativeStylesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Anlatım biçimleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>AÇIKLAMA</text>
        <text x="65" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bilgi verme</text>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>TARTIŞMA</text>
        <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">görüş çürütme</text>
      </g>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="70" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>BETİMLEME</text>
        <text x="65" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">görsel tasvir (durağan)</text>
        <text x="195" y="70" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>ÖYKÜLEME</text>
        <text x="195" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">olay-zaman akışı (hareket)</text>
      </g>
      <text x="130" y="100" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">dört farklı yaklaşım biçimi</text>
    </svg>
  );
}

/** 11 — Betimleme vs öyküleme: sıfat yoğunluğu vs fiil/zaman yoğunluğu. */
export function DescriptionVsNarrationTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Betimleme öyküleme ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>
          &quot;Deniz masmaviydi, kumlar altın renginde parlıyordu.&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sıfat yoğun, DURAĞAN → BETİMLEME</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>
          &quot;Kapıyı açtı, içeri girdi, ışığı yaktı.&quot;
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">fiil ve zaman yoğun, HAREKET → ÖYKÜLEME</text>
      <text x="130" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>sıfat mı fiil mi baskın — bu ayrımı yapar</text>
    </svg>
  );
}

/** 12 — Okuma stratejisi: boşluğa uygun cümle getirme, öncesi-sonrası bağı. */
export function ReadingStrategyWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Okuma stratejisi ve boşluğa uygun cümle">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">...uykusuz kaldı. (BOŞLUK) Sabah geç kalktı.</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="40" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>öncesi: uykusuzluk</text>
        <text x="195" y="40" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>sonrası: geç kalkma</text>
      </g>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          boşluk: bu ikisini bağlayan bir cümle olmalı
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">1. konuyu belirle 2. öncesi-sonrası oku 3. bağı kuran şıkkı seç</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="102" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>okuma stratejisi: önce sor, sonra tara — baştan sona ezbere okuma</text>
    </svg>
  );
}
