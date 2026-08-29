import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-04 Sözel Mantık için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Sözel mantığın doğası: formül yok, öncüllerden kesin sonuç. */
export function NatureOfVerbalLogicDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sözel mantığın doğası">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Ezberlenecek bir FORMÜL YOK
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">verilen ÖNCÜLLERDEN kesin sonuca ulaşılır</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          YÖNTEM: düzenli gösterim + sistematik eleme
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sıralama, eşleştirme, kan bağı — hepsi aynı akıl yürütme mantığı</text>
    </svg>
  );
}

/** 2 — Evrensel çözüm stratejisi: 4 adım. */
export function UniversalStrategyVerbalDiagram() {
  return (
    <svg viewBox="0 0 280 100" className="h-auto w-full max-w-md text-foreground" aria-label="Sözel mantık evrensel stratejisi">
      <g className={HOVER_HIGHLIGHT}>
        {["1. Şema/tabloya dök", "2. Kesin ipucundan başla", "3. Olumsuzla ele", "4. Kalan = cevap"].map((t, i) => (
          <text key={t} x={35 + i * 70} textLength="62" lengthAdjust="spacingAndGlyphs" y="30" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>
            {t}
          </text>
        ))}
      </g>
      <line x1="20" y1="42" x2="260" y2="42" stroke="currentColor" strokeWidth="1" />
      {[70, 140, 210].map((x) => (
        <text key={x} x={x} y="38" textAnchor="middle" className="fill-current text-sm">→</text>
      ))}
      <text x="140" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>tüm soru tiplerinde aynı iskelet</text>
      <text x="140" y="85" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;yalnız, hemen, en&quot; → güçlü/kesin ipucu sinyalidir</text>
    </svg>
  );
}

/** 3 — Sıralama sorusu: kişilerin bir eksen üzerinde dizilmesi. */
export function OrderingDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralama sorusu şeması">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">&quot;A, B&apos;nin önünde; C, A&apos;nın arkasında.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        {["A", "B", "C"].map((t, i) => (
          <g key={t}>
            <circle cx={70 + i * 60} cy="50" r="16" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
            <text x={70 + i * 60} y="55" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>{t}</text>
          </g>
        ))}
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="85" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>sıra: A — B — C (koşullar eksene dökülünce netleşir)</text>
    </svg>
  );
}

/** 4 — Sıralama yönü tuzağı: "önünde" bakış açısına göre değişir. */
export function OrderingDirectionTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sıralama yönü tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;A, B&apos;nin önünde&quot; — hangi yön?
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kuyrukta mı, masada mı, hangi eksende?</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          yön BAŞTAN sabitlenmezse ters okunur
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">tüm koşulları AYNI yön kabulüyle uygula, yarı yolda değiştirme</text>
    </svg>
  );
}

/** 5 — Eşleştirme sorusu: kişi-meslek-renk tablosu worked örnek. */
export function MatchingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Eşleştirme sorusu worked örnek">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">3 kişi, 3 meslek — kim doktor?</text>
      <g className={HOVER_HIGHLIGHT}>
        <rect x="40" y="26" width="180" height="55" rx="4" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <line x1="100" y1="26" x2="100" y2="81" stroke={TEACH_PRIMARY} strokeWidth="1" />
        <line x1="160" y1="26" x2="160" y2="81" stroke={TEACH_PRIMARY} strokeWidth="1" />
        <line x1="40" y1="44" x2="220" y2="44" stroke={TEACH_PRIMARY} strokeWidth="1" />
        <text x="70" y="38" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Ali</text>
        <text x="130" y="38" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Veli</text>
        <text x="190" y="38" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Can</text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">kesin ipucundan başlanır, çelişen kutular elenir</text>
    </svg>
  );
}

/** 6 — Olumlu vs olumsuz ipucu: yerleştirme vs eleme. */
export function PositiveNegativeClueDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Olumlu ve olumsuz ipucu farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Olumlu: &quot;X, doktordur&quot; → DOĞRUDAN YERLEŞTİRİR
        </text>
      </g>
      <line x1="20" y1="35" x2="240" y2="35" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="55" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Olumsuz: &quot;X, doktor DEĞİLDİR&quot; → yalnızca ELER
        </text>
      </g>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">olumsuz ipucu tek başına yerleştirme yapmaz</text>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>olumsuzu olumlu gibi kullanmak yaygın bir hatadır</text>
    </svg>
  );
}

/** 7 — "Kesinlikle doğrudur" vs "olabilir": tüm dizilimler vs en az biri. */
export function DefinitelyVsPossiblyDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesinlikle doğru ve olabilir farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          KESİNLİKLE DOĞRU: TÜM olası dizilimlerde geçerli
        </text>
      </g>
      <line x1="20" y1="35" x2="240" y2="35" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="55" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          OLABİLİR: EN AZ BİR dizilimde geçerli
        </text>
      </g>
      <text x="130" y="75" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bir ifade birden fazla dizilime izin veriyorsa</text>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hangisi sorulduğuna dikkat: kesin mi, olası mı?</text>
    </svg>
  );
}

/** 8 — Kesin doğru tuzağı: tek karşı dizilim iddiayı çürütür. */
export function DefinitelyTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesinlikle doğru tuzağı">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-xs">&quot;A her zaman ortada oturur&quot; iddiası</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>3 farklı dizilim mümkün; birinde A kenarda</text>
      </g>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="72" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          TEK bir karşı dizilim → iddia ÇÜRÜR
        </text>
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;kesinlikle doğru&quot; demeden ÖNCE tüm olasılıklar kontrol edilmeli</text>
    </svg>
  );
}

/** 9 — Kan bağı sorusu: aile ağacı worked örnek. */
export function FamilyTreeWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Kan bağı aile ağacı">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;Babamın tek kız kardeşinin oğlu&quot; kimdir?</text>
      <g className={HOVER_HIGHLIGHT}>
        <circle cx="90" cy="40" r="16" fill="none" stroke={TEACH_PRIMARY} strokeWidth="1.5" />
        <text x="90" y="45" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_PRIMARY }}>Baba</text>
        <circle cx="170" cy="40" r="16" fill="none" stroke={TEACH_WARNING} strokeWidth="1.5" />
        <text x="170" y="45" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_WARNING }}>Halam</text>
        <line x1="106" y1="40" x2="154" y2="40" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" />
        <circle cx="170" cy="80" r="16" fill="none" stroke={TEACH_SUCCESS} strokeWidth="1.5" />
        <text x="170" y="85" textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: TEACH_SUCCESS }}>Kuzenim</text>
        <line x1="170" y1="56" x2="170" y2="64" stroke="currentColor" strokeWidth="1" />
      </g>
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="100" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>halanın oğlu = kuzenim (aile ağacı adım adım kurulur)</text>
    </svg>
  );
}

/** 10 — Gruplama/konumlandırma ve zaman yönetimi: şıklardan test etme. */
export function GroupingTimeManagementDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Gruplama ve zaman yönetimi stratejisi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Gruplama/konumlandırma: düzeni ŞEKLE dök
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">masa/oda/kat yerleşimini çizerek görselleştir</text>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Uzun sürüyorsa: şıkları koşullarda TEST ET
        </text>
      </g>
      <text x="130" y="88" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çelişki çıkaran şık elenir, kalan doğru cevaptır</text>
    </svg>
  );
}
