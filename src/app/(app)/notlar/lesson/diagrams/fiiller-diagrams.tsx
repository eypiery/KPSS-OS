import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TRK-10 Fiiller için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Haber kipleri: zaman bildiren beş kip. */
export function NarrativeMoodsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Haber kipleri">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">HABER KİPLERİ — ZAMAN bildirir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="52" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>geldi (di&apos;li)</text>
        <text x="130" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>gelmiş (miş&apos;li)</text>
        <text x="208" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>geliyor (şimdi)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="90" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>gelecek (gelecek)</text>
        <text x="185" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>gelir (geniş)</text>
      </g>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>her biri eylemin NE ZAMAN olduğunu bildirir</text>
    </svg>
  );
}

/** 2 — Dilek kipleri: zaman yok, dilek bildiren dört kip. */
export function WishMoodsDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Dilek kipleri">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">DİLEK KİPLERİ — ZAMAN bildirmez</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>istek: gele</text>
        <text x="195" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>şart: gelse</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>gereklilik: gelmeli</text>
        <text x="195" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>emir: gel (eksiz)</text>
      </g>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="88" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>NE ZAMAN olduğunu değil, bir TASARIYI bildirir</text>
    </svg>
  );
}

/** 3 — Haber vs dilek kipi: zaman var mı testi. */
export function NarrativeVsWishTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Haber ve dilek kipi farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Geldi.&quot; → GERÇEKLEŞMİŞ, kesin ZAMAN var
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">HABER kipi</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="68" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;Gelse.&quot; → TASARI, ZAMAN yok
        </text>
      </g>
      <text x="130" y="84" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">DİLEK kipi — &quot;ne zaman geldi?&quot; sorusu buna sorulmaz</text>
    </svg>
  );
}

/** 4 — Ek fiil: isim yüklemleştirme ve birleşik zaman yapma. */
export function CopulaDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Ek fiilin iki görevi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          öğrenci<tspan style={{ fill: TEACH_SUCCESS }}>yim</tspan> — İSMİ YÜKLEM yapar
        </text>
      </g>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;öğrenci&quot; bir isim, ek fiille yüklem oldu</text>
      <line x1="20" y1="48" x2="240" y2="48" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          geliyor<tspan style={{ fill: TEACH_SUCCESS }}>du</tspan> — BİRLEŞİK ZAMAN yapar
        </text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">&quot;geliyor idi&quot;: basit zaman + ek fiil (-idi)</text>
    </svg>
  );
}

/** 5 — Fiilimsi keşfi: yüklem olamaz, kip-kişi eki alamaz testi. */
export function VerbalNounIntroDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Fiilimsi tanıma testi">
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="18" textAnchor="middle" className="fill-current text-sm">&quot;gelen adam&quot; içindeki &quot;gelen&quot; bir yüklem mi?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="42" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Hayır — cümlenin yüklemi &quot;adam&quot;a bağlı başka bir fiil
        </text>
      </g>
      <line x1="20" y1="52" x2="240" y2="52" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="74" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;gelen&quot;: fiilden türedi ama İSMİ NİTELİYOR (sıfat gibi)
        </text>
      </g>
      <text x="130" y="90" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">FİİLİMSİ: yüklem olamaz, kip-kişi eki almaz</text>
    </svg>
  );
}

/** 6 — Fiilimsi türleri: isim-fiil, sıfat-fiil, zarf-fiil. */
export function VerbalNounTypesDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Fiilimsi türleri">
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>İSİM-FİİL</text>
        <text x="65" y="40" textAnchor="middle" className="fill-current text-[10px]">koşmak, gelme</text>
        <text x="65" y="52" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">-mek/-ma/-ış</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="195" y="25" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>SIFAT-FİİL</text>
        <text x="195" y="40" textAnchor="middle" className="fill-current text-[10px]">gelen, okunacak</text>
        <text x="195" y="52" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">-en/-ecek/-dik/-miş</text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="80" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>ZARF-FİİL: koşarak, görünce</text>
        <text x="130" y="93" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">-ip/-erek/-ince/-ken/-meden</text>
      </g>
    </svg>
  );
}

/** 7 — Fiil vs fiilimsi: yüklem olabilme testi + -ma tuzağı. */
export function VerbVsVerbalNounTrapDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Fiil ve fiilimsi ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="22" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          &quot;Geldi.&quot; → FİİL (yüklem, kip-kişi eki var)
        </text>
      </g>
      <line x1="20" y1="32" x2="240" y2="32" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="52" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;gelince, gelen&quot; → FİİLİMSİ (yüklem olamaz)
        </text>
      </g>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>
          &quot;gelme&quot; (isim-fiil) ≠ &quot;gelme!&quot; (olumsuz emir)
        </text>
      </g>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">aynı ek (-ma/-me) iki farklı görevde olabilir</text>
    </svg>
  );
}

/** 8 — Çatı: özne-yüklem ilişkisi (etken, edilgen, dönüşlü, işteş). */
export function VoiceSubjectDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Çatıda özne yüklem ilişkisi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ÖZNE-YÜKLEM ilişkisi</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>etken: yazdı</text>
        <text x="195" y="36" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>edilgen: yazıldı</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_SUCCESS }}>dönüşlü: yıkandı</text>
        <text x="195" y="58" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_DANGER }}>işteş: bakıştılar</text>
      </g>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>özne işi kendi mi yapıyor, birlikte mi, belirsiz mi?</text>
    </svg>
  );
}

/** 9 — Edilgen vs dönüşlü çatı: aynı ek, farklı anlam testi. */
export function PassiveVsReflexiveTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Edilgen ve dönüşlü çatı farkı">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;yıkandı&quot; — aynı ek (-in), iki farklı anlam</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="38" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Çamaşır yıkandı. → EDİLGEN
        </text>
      </g>
      <text x="130" y="52" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">işi yapan BELİRSİZ (biri yıkadı)</text>
      <line x1="20" y1="62" x2="240" y2="62" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="82" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Çocuk yıkandı. → DÖNÜŞLÜ
        </text>
      </g>
      <text x="130" y="96" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">özne KENDİNE yaptı (kendini yıkadı)</text>
    </svg>
  );
}

/** 10 — Çatı: nesne-yüklem ilişkisi (geçişli, geçişsiz, ettirgen). */
export function VoiceObjectDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Çatıda nesne yüklem ilişkisi">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs text-muted-foreground">NESNE-YÜKLEM ilişkisi</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>geçişli: kitabı okudu</text>
        <text x="195" y="38" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_WARNING }}>geçişsiz: uyudu</text>
      </g>
      <line x1="20" y1="50" x2="240" y2="50" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="70" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_SUCCESS }}>ettirgen/oldurgan: koştur-, yazdır-</text>
      </g>
      <text x="130" y="86" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">-dir/-t ekiyle geçişlilik ARTAR (nesne eklenir)</text>
    </svg>
  );
}

/** 11 — Genel fiil analizi: bir cümlede kip + fiilimsi + çatı bir arada. */
export function FinalVerbAnalysisWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel fiil analizi worked örnek">
      <text x="130" y="16" textAnchor="middle" className="fill-current text-xs">&quot;Koşarak gelen çocuk kapıyı açtırdı.&quot;</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="38" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>koşarak → zarf-fiil</text>
        <text x="195" y="38" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>gelen → sıfat-fiil</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="58" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>açtırdı → ettirgen çatı + di&apos;li geçmiş (haber kipi)</text>
      </g>
      <line x1="20" y1="70" x2="240" y2="70" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" textLength="252" lengthAdjust="spacingAndGlyphs" y="90" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_PRIMARY }}>tek cümlede fiilimsi + kip + çatı bir arada test edilebilir</text>
      <text x="130" y="104" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yalnızca &quot;açtırdı&quot; cümlenin gerçek YÜKLEMİDİR</text>
    </svg>
  );
}
