import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-02 Cümlede Anlam için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Nesnel vs öznel cümle: kanıtlanabilirlik ölçütü. */
export function ObjectiveSubjectiveDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Nesnel ve öznel cümle ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          NESNEL: &quot;Su 100°C&apos;de kaynar.&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">herkes doğrular, KANITLANABİLİR</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          ÖZNEL: &quot;En güzel mevsim ilkbahardır.&quot;
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kişiden kişiye değişir, KANITLANAMAZ</text>
      <text x="130" y="98" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>tek ölçüt: kanıtlanabilir mi?</text>
    </svg>
  );
}

/** 2 — Sayısal veri içeren cümle tuzağı: rakam olması cümleyi nesnel yapmaz. */
export function NumericSubjectiveTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sayısal veri tuzağı">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="18" textAnchor="middle" className="fill-current text-sm">&quot;Film 120 dakika sürdü ama çok sıkıcıydı.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="42" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>120 dakika</text>
        <text x="80" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ölçülebilir → NESNEL</text>
        <text x="195" y="42" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>çok sıkıcıydı</text>
        <text x="195" y="58" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">değerlendirme → ÖZNEL</text>
      </g>
      <line x1="20" y1="68" x2="240" y2="68" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>cümlede bir sayı geçmesi TÜMÜNÜ nesnel yapmaz</text>
    </svg>
  );
}

/** 3 — Kesinlik: kesin yargı vs olasılık/tahmin ifadeleri. */
export function CertaintyVsProbabilityDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesin yargı ve olasılık ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Sınavı kazandı.&quot; → KESİN
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kuşkuya yer bırakmaz</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Sınavı kazanmış olmalı.&quot; → OLASILIK
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">-malı, olabilir, sanırım, galiba → kesinlik YOK</text>
    </svg>
  );
}

/** 4 — Neden-sonuç ilişkisi: gerçekleşmiş bir neden, ok ile sonuca bağlanır. */
export function CauseEffectDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Neden-sonuç ilişkisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="70" y="35" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>Yağmur yağdı</text>
        <text x="70" y="52" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">(GERÇEKLEŞMİŞ neden)</text>
        <line x1="105" y1="38" x2="155" y2="38" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
        <text x="130" y="30" textAnchor="middle" className="fill-current text-lg">→</text>
        <text x="195" y="35" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>maç ertelendi</text>
        <text x="195" y="52" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">(sonuç)</text>
      </g>
      <text x="130" y="78" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>ipucu: &quot;-dığı için&quot;, &quot;-den dolayı&quot;</text>
    </svg>
  );
}

/** 5 — Neden-sonuç vs amaç-sonuç: gerçekleşmiş neden vs henüz gerçekleşmemiş amaç. */
export function CauseVsPurposeTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Neden-sonuç ve amaç-sonuç farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Yağmur yağdığı İÇİN...&quot; → NEDEN-SONUÇ
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">neden zaten GERÇEKLEŞMİŞ</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Kazanmak İÇİN çalıştı.&quot; → AMAÇ-SONUÇ
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">amaç HENÜZ gerçekleşmedi (kazanıp kazanmadığı belirsiz)</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>&quot;-dığı için&quot; (olmuş) ≠ &quot;-mek için&quot; (henüz olmamış)</text>
    </svg>
  );
}

/** 6 — Koşul ve karşılaştırma ilişkileri: örnek cümlelerle. */
export function ConditionComparisonDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Koşul ve karşılaştırma ilişkileri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          KOŞUL: &quot;Erken kalkarsan yetişirsin.&quot;
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">şart sağlanmalı: &quot;-se/-dıkça&quot;</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          KARŞILAŞTIRMA: &quot;Bu, ondan DAHA hızlı.&quot;
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki öge kıyaslanır: &quot;daha, en, göre, kadar&quot;</text>
    </svg>
  );
}

/** 7 — Örtülü anlam: söylenen vs sezdirilen ileti. */
export function ImpliedMeaningDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Örtülü anlam">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">&quot;Bugün de mi geç kaldın?&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="42" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>görünen: bugünkü geç kalma sorusu</text>
      </g>
      <text x="130" y="58" textAnchor="middle" className="fill-current text-lg">↓ &quot;de mi&quot; sözü ne sezdiriyor?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          örtülü: daha ÖNCE de geç kalmış
        </text>
      </g>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">doğrudan söylenmedi ama cümle bunu sezdiriyor</text>
    </svg>
  );
}

/** 8 — Cümleden kesinlikle çıkarılabilir mi: doğrudan bilgi vs sezdirilen bilgi. */
export function DefiniteInferenceWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesinlikle çıkarılabilir mi testi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;Ali, üç yıldır çalıştığı bu işten istifa etti.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          KESİN: iş 3 yıl sürmüş, istifa etmiş
        </text>
      </g>
      <text x="130" y="55" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">açıkça söylenmiş</text>
      <line x1="20" y1="65" x2="240" y2="65" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="85" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          KESİN DEĞİL: &quot;işten memnun değildi&quot;
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bu bir yorum/tahmindir, cümlede YOK</text>
    </svg>
  );
}

/** 9 — Duygu ve tutum bildiren cümleler: sitem, pişmanlık, öneri karşılaştırması. */
export function EmotionAttitudeDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Duygu ve tutum bildiren cümleler">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>SİTEM: &quot;Hiç mi aramazsın?&quot;</text>
        <text x="130" y="35" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">karşıdakinin davranışından duyulan gücenme</text>
      </g>
      <line x1="20" y1="45" x2="240" y2="45" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>PİŞMANLIK: &quot;Keşke gelmeseydim.&quot;</text>
        <text x="130" y="77" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kendi geçmiş kararına üzülme</text>
      </g>
      <line x1="20" y1="85" x2="240" y2="85" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="100" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>ÖNERİ: &quot;Erken çıksan iyi olur.&quot;</text>
      </g>
    </svg>
  );
}
