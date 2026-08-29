import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** TAR-12 Atatürk İlkeleri ve Atatürkçülük için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Altı temel ilke: genel bakış. */
export function SixPrinciplesOverviewDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Altı temel ilke genel bakış">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="16" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Altı Temel İlke (6 ok)
        </text>
      </g>
      <text x="130" y="30" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">CHP&apos;nin simgesi</text>
      <line x1="20" y1="40" x2="240" y2="40" stroke="currentColor" strokeWidth="0.5" />
      <text x="65" y="56" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_SUCCESS }}>Cumhuriyetçilik</text>
      <text x="130" y="56" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_WARNING }}>Milliyetçilik</text>
      <text x="195" y="56" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_DANGER }}>Halkçılık</text>
      <text x="65" y="70" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_PRIMARY }}>Devletçilik</text>
      <text x="130" y="70" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_SUCCESS }}>Laiklik</text>
      <text x="195" y="70" textAnchor="middle" className="text-[8px] font-medium" style={{ fill: TEACH_WARNING }}>İnkılapçılık</text>
      <line x1="20" y1="82" x2="240" y2="82" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="98" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>1937&apos;de anayasaya girdi</text>
    </svg>
  );
}

/** 2 — Cumhuriyetçilik ve Milliyetçilik. */
export function CumhuriyetcilikMilliyetcilikDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Cumhuriyetçilik ve Milliyetçilik">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          Cumhuriyetçilik
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">egemenlik MİLLETTE — cumhuriyet ilanı, TBMM</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="60" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Milliyetçilik
        </text>
      </g>
      <text x="130" y="74" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">IRK değil ortak vatan-kültür-dil birliği</text>
      <line x1="20" y1="84" x2="240" y2="84" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="100" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>TDK, TTK, Misak-ı Millî bu ilkeye dayanır</text>
    </svg>
  );
}

/** 3 — Halkçılık vs Milliyetçilik. */
export function HalkcilikVsMilliyetcilikTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Halkçılık ve Milliyetçilik farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Halkçılık → İÇ eşitlik, sınıfsızlık
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">toplum İÇİNDE ayrıcalık reddi</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          Milliyetçilik → ulus BİRLİĞİ
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">DIŞA karşı ortak kimlik/bağımsızlık</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>biri içe (eşitlik), diğeri dışa (birlik) bakar</text>
    </svg>
  );
}

/** 4 — Halkçılık: eşitlik ve sınıfsızlık. */
export function HalkcilikDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Halkçılık ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Halkçılık
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">sınıf/ayrıcalık reddi, halkın eşitliği</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Medeni Kanun</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>kadın hakları</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="78" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>aşarın kaldırılması</text>
        <text x="195" y="78" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>soyadı kanunu</text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>herkes kanun önünde eşit sayılır</text>
    </svg>
  );
}

/** 5 — Devletçilik: ekonomide devletin öncü rolü. */
export function DevletcilikDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Devletçilik ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Devletçilik
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">ekonomide devletin ÖNCÜ/düzenleyici rolü</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>Beş Yıllık Sanayi Planı</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>KİT&apos;ler</text>
      </g>
      <text x="130" y="76" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">+ devlet bankaları</text>
      <text x="130" y="90" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>özel sermaye yetersiz kaldığı alanlarda</text>
    </svg>
  );
}

/** 6 — Devletçilik vs Halkçılık. */
export function DevletcilikVsHalkcilikTrapDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Devletçilik ve Halkçılık farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Devletçilik → EKONOMİK alan
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">devlet üretim ve yatırımda öncüdür</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Halkçılık → TOPLUMSAL alan
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">bireyler arası eşitlik ve sınıfsızlık</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>biri devletin rolü, diğeri bireyler arası ilişki</text>
    </svg>
  );
}

/** 7 — Discovery: Halifeliğin kaldırılması hangi ilkeyle ilişkili? */
export function CaliphateAbolitionPrincipleDiscoveryDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Halifeliğin kaldırılması hangi ilke keşfi">
      <text x="130" y="14" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="fill-current text-xs">Halifeliğin kaldırılması yönetim biçimiyle mi ilgili?</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="34" textAnchor="middle" textLength="252" lengthAdjust="spacingAndGlyphs" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          Halifeliğin kaldırılması → DİNÎ liderlik makamı
        </text>
      </g>
      <text x="130" y="48" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">yönetim biçimini değil DİN-DEVLET ilişkisini ilgilendirir</text>
      <text x="130" y="62" textAnchor="middle" className="fill-current text-[10px]">↓</text>
      <line x1="20" y1="72" x2="240" y2="72" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="90" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          İlişkili ilke: LAİKLİK
        </text>
      </g>
      <text x="130" y="104" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">Cumhuriyetçilik DEĞİL</text>
    </svg>
  );
}

/** 8 — Laiklik: din-devlet ayrımı. */
export function LaiklikDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Laiklik ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="18" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          Laiklik
        </text>
      </g>
      <text x="130" y="32" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">din-devlet ayrımı, din-vicdan özgürlüğü, akıl-bilim</text>
      <line x1="20" y1="42" x2="240" y2="42" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>halifelik kaldırma</text>
        <text x="195" y="60" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Tevhid-i Tedrisat</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Medeni Kanun</text>
        <text x="195" y="76" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>tekke-zaviye kapatma</text>
      </g>
      <text x="130" y="94" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>1928: &quot;devletin dini İslam&apos;dır&quot; ibaresi çıkarıldı</text>
    </svg>
  );
}

/** 9 — İnkılapçılık: sürekli yenilenme. */
export function InkilapcilikDiagram() {
  return (
    <svg viewBox="0 0 260 90" className="h-auto w-full max-w-sm text-foreground" aria-label="İnkılapçılık ilkesi">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          İnkılapçılık (Devrimcilik)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">çağın gereklerine göre SÜREKLİ yenilenme</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="64" textAnchor="middle" className="text-xs font-semibold" style={{ fill: TEACH_WARNING }}>
        tek bir inkılaba değil TÜM inkılaplara bağlıdır
      </text>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">atılan adımların korunması + geliştirilmesi</text>
    </svg>
  );
}

/** 10 — Temel ilke vs bütünleyici ilke. */
export function TemelVsButunleyiciTrapDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Temel ilke ve bütünleyici ilke farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="20" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          TEMEL İLKE → 6 ok (anayasada, 1937)
        </text>
      </g>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">Cumhuriyetçilik...İnkılapçılık</text>
      <line x1="20" y1="46" x2="240" y2="46" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="64" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          BÜTÜNLEYİCİ İLKE → temeli destekler
        </text>
      </g>
      <text x="130" y="80" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">millî egemenlik, yurtta sulh cihanda sulh</text>
      <text x="130" y="93" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>&quot;temel ilke&quot; sorusunda bütünleyici çeldiricidir</text>
    </svg>
  );
}

/** 11 — Genel inkılap-ilke eşleştirme testi. */
export function FinalPrincipleMatchingWorkedDiagram() {
  return (
    <svg viewBox="0 0 260 115" className="h-auto w-full max-w-sm text-foreground" aria-label="Genel inkılap ilke eşleştirme testi">
      <text x="130" y="14" textAnchor="middle" className="fill-current text-xs">İnkılapları ilkelerle eşleştir</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_PRIMARY }}>Halifelik kaldırma → Laiklik</text>
        <text x="195" y="34" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_SUCCESS }}>TDK/TTK → Milliyetçilik</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="65" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>Medeni Kanun → Halkçılık</text>
        <text x="195" y="52" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>Beş Yıllık Plan → Devletçilik</text>
      </g>
      <line x1="20" y1="64" x2="240" y2="64" stroke="currentColor" strokeWidth="0.5" />
      <text x="130" y="82" textAnchor="middle" className="text-[10px] font-medium" style={{ fill: TEACH_PRIMARY }}>bir inkılap birden çok ilkeyle ilişkili olabilir</text>
      <text x="130" y="98" textAnchor="middle" className="fill-current text-[9px] text-muted-foreground">soru &quot;en çok&quot; derse BASKIN ilke seçilir</text>
      <text x="130" y="112" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_WARNING }}>ör: Medeni Kanun → halkçılık + laiklik</text>
    </svg>
  );
}

/**
 * 0 — SAYFA İSKELETİ (Premium Lesson Standard v1.2): bu konu KRONOLOJİK
 * değil KATEGORİKTİR — 6 ilke + örnek inkılap tek bakışta bir İLİŞKİ
 * HARİTASI olarak gösterilir (Tarih'in yapısal anlatım biçimi).
 */
export function PrinciplesMasterMapDiagram() {
  const principles: Array<{ x: number; y: number; name: string; example: string; color: string }> = [
    { x: 90, y: 40, name: "Cumhuriyetçilik", example: "TBMM, egemenlik millette", color: TEACH_PRIMARY },
    { x: 280, y: 40, name: "Milliyetçilik", example: "TDK, TTK, Misak-ı Millî", color: TEACH_SUCCESS },
    { x: 470, y: 40, name: "Halkçılık", example: "Medeni Kanun, aşar kalktı", color: TEACH_WARNING },
    { x: 90, y: 110, name: "Devletçilik", example: "5 Yıllık Plan, KİT", color: TEACH_DANGER },
    { x: 280, y: 110, name: "Laiklik", example: "Halifelik kalktı, T. Tedrisat", color: TEACH_PRIMARY },
    { x: 470, y: 110, name: "İnkılapçılık", example: "sürekli yenilenme", color: TEACH_SUCCESS },
  ];
  return (
    <svg viewBox="0 0 560 165" className="h-auto w-full text-foreground" aria-label="Atatürk İlkeleri genel ilişki haritası">
      <text x="280" y="14" textAnchor="middle" className="fill-current text-xs text-muted-foreground">ALTI TEMEL İLKE (6 OK) — 1937&apos;DE ANAYASADA</text>
      {principles.map((p) => (
        <g key={p.name} className={HOVER_HIGHLIGHT}>
          <rect x={p.x - 80} y={p.y - 22} width="160" height="48" rx="6" style={{ fill: p.color, fillOpacity: 0.12, stroke: p.color, strokeWidth: 1 }} />
          <text x={p.x} y={p.y - 6} textAnchor="middle" className="text-[9px] font-semibold" style={{ fill: p.color }}>
            {p.name}
          </text>
          <text
            x={p.x}
            y={p.y + 10}
            textAnchor="middle"
            textLength={140}
            lengthAdjust="spacingAndGlyphs"
            className="fill-current text-[7px] text-muted-foreground"
          >
            {p.example}
          </text>
        </g>
      ))}
      <line x1="15" y1="140" x2="545" y2="140" stroke="currentColor" strokeWidth="0.5" className="text-muted-foreground" />
      <text x="280" y="156" textAnchor="middle" className="text-[9px] font-medium" style={{ fill: TEACH_DANGER }}>
        bütünleyici ilkeler (millî egemenlik, yurtta sulh) 6 ok&apos;a DAHİL DEĞİLDİR
      </text>
    </svg>
  );
}
