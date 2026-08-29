import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-12 Cümle Türleri için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Yüklemine göre: fiil cümlesi vs isim cümlesi. */
export function VerbNounSentenceDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Fiil ve isim cümlesi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">YÜKLEMİNE GÖRE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Çocuk uyudu. → FİİL CÜMLESİ
        </text>
      </g>
      <text x="130" y="50" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüklem çekimli bir fiildir</text>
      <line x1="20" y1="60" x2="240" y2="60" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          O, öğretmendir. → İSİM CÜMLESİ
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüklem ek fiil almış bir isimdir</text>
    </svg>
  );
}

/** 2 — Yüklemin yerine göre: kurallı, devrik, eksiltili. */
export function PredicatePositionDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Yüklemin yerine göre cümleler">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">YÜKLEMİN YERİNE GÖRE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
          kurallı: Ali okula gitti. (yüklem SONDA)
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>
          devrik: Gitti Ali okula. (yüklem BAŞTA)
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>
          eksiltili: Bahçede güzel çiçekler... (yüklem YOK)
        </text>
      </g>
      <line x1="20" y1="80" x2="240" y2="80" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="94" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>üçünü ayıran: yüklem var mı, nerede?</text>
    </svg>
  );
}

/** 3 — Devrik vs eksiltili: yüklem var mı testi. */
export function InvertedVsElatedTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Devrik ve eksiltili cümle farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Gitti Ali okula. → DEVRİK
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüklem VAR (&quot;gitti&quot;) ama sonda değil</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="66" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Bahçede güzel çiçekler... → EKSİLTİLİ
        </text>
      </g>
      <text x="130" y="82" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yüklem HİÇ YOK, bağlamla tamamlanıyor</text>
    </svg>
  );
}

/** 4 — Anlamına göre: olumlu/olumsuz/soru/ünlem. */
export function MeaningTypesDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Anlamına göre cümle türleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ANLAMINA GÖRE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>olumlu: Geldi.</text>
        <text x="195" y="34" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>olumsuz: Gelmedi.</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>soru: Geldi mi?</text>
        <text x="195" y="52" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>ünlem: Ne güzel gün!</text>
      </g>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="84" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_DANGER }}>
          &quot;Sanki gelecek de görecek!&quot; → biçimce OLUMLU, anlamca OLUMSUZ
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">= gelmeyecek anlamı taşıyor</text>
    </svg>
  );
}

/** 5 — Yapısına göre: basit cümle (fiilimsi yok). */
export function SimpleSentenceDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Basit cümle">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">YAPISINA GÖRE — en sık soru</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="38" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Çocuklar bahçede oynuyor. → BASİT
        </text>
      </g>
      <text x="130" y="54" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tek yüklem var, FİİLİMSİ (yan cümlecik) YOK</text>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="80" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>cümle uzunluğu değil, fiilimsi varlığı belirler</text>
    </svg>
  );
}

/** 6 — Discovery: fiilimsi testi → girişik birleşik keşfi. */
export function VerbalNounTestDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Fiilimsi testiyle birleşik cümle keşfi">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="16" textAnchor="middle" className="fill-current text-sm">&quot;Koşarak geldi.&quot; — bu cümle kaç yargı/eylem içeriyor?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="40" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;koşarak&quot; bir zarf-fiil (fiilimsi) — YAN CÜMLECİK kurar
        </text>
      </g>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Tek yüklem (&quot;geldi&quot;) olsa da fiilimsi VAR → BASİT DEĞİL
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">→ GİRİŞİK BİRLEŞİK cümle (TRK-10 fiilimsi bilgisiyle bağlantılı)</text>
    </svg>
  );
}

/** 7 — Birleşik cümle türleri: girişik, şartlı, iç içe, ki'li. */
export function ComplexSentenceTypesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Birleşik cümle türleri">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">BİRLEŞİK CÜMLE TÜRLERİ</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>girişik: Koşarak geldi.</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>şartlı: Çalışırsan kazanırsın.</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="54" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>iç içe: Ali &quot;gel&quot; dedi.</text>
        <text x="195" y="54" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>ki&apos;li: Duydum ki gelmiş.</text>
      </g>
      <line x1="20" y1="66" x2="240" y2="66" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="84" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>hepsinde bir TEMEL cümle + en az bir YAN cümlecik var</text>
    </svg>
  );
}

/** 8 — Basit vs birleşik: uzunluk yanıltıcı tuzağı. */
export function SimpleVsComplexTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Basit ve birleşik cümle uzunluk tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Küçük kardeşim bahçede topla neşeyle oynuyor.
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">UZUN ama fiilimsi yok → BASİT</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          Gülerek geldi.
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">KISA ama fiilimsi var → BİRLEŞİK</text>
      <text x="130" y="96" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>uzunluk yanıltır, fiilimsi testi kesin sonuç verir</text>
    </svg>
  );
}

/** 9 — Sıralı ve bağlı cümle. */
export function CoordinateAndConjunctSentenceDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralı ve bağlı cümle">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">SIRALI ve BAĞLI CÜMLE</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>
          sıralı: Kalktı, giyindi, çıktı. (virgülle)
        </text>
      </g>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>
          bağlı: Geldi ama görmedi. (bağlaçla)
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ikisi de BAĞIMSIZ, tek başına anlamlı cümlelerden oluşur</text>
    </svg>
  );
}

/** 10 — Sıralı/bağlı vs birleşik: bağımsız cümle mi yan cümlecik mi. */
export function CoordinateVsComplexTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralı ve birleşik cümle farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Kalktı, giyindi. → SIRALI
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her ikisi de TEK BAŞINA tam bir yargı (bağımsız)</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
          Koşarak geldi. → BİRLEŞİK
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;koşarak&quot; TEK BAŞINA yargı bildirmez (bağımlı yan cümlecik)</text>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>bağımsız mı bağımlı mı — ayrımı bu belirler</text>
    </svg>
  );
}

/** 11 — Genel cümle türü analizi: dört ölçüt bir arada. */
export function FinalSentenceTypeWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 120" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel cümle türü worked örnek">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">&quot;Erken kalkan öğrenci mi başarılı olur?&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>yüklemine göre: fiil cümlesi</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>yerine göre: kurallı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>anlamına göre: soru</text>
        <text x="195" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>yapısına göre: birleşik</text>
      </g>
      <text x="130" y="68" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">(&quot;kalkan&quot; sıfat-fiil → yan cümlecik var)</text>
      <line x1="20" y1="78" x2="240" y2="78" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="96" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>bir cümle dört ölçütte AYNI ANDA sınıflanabilir</text>
      <text x="130" y="112" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her ölçüt kendi sorusuyla bağımsız incelenir</text>
    </svg>
  );
}
