import { HOVER_HIGHLIGHT, TEACH_DANGER, TEACH_PRIMARY, TEACH_SUCCESS, TEACH_WARNING } from "./diagram-utils";

/** MAT-12 Birinci Dereceden Denklemler için elle çizilmiş, öğretici SVG şemalar. */

/** 1 — Denklem ve eşitliğin korunumu: ax+b=0, iki tarafa aynı işlem. */
export function EquationBalanceDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Denklem ve eşitliğin korunumu">
      <text x="130" y="22" textAnchor="middle" className="fill-current text-sm">ax + b = 0 (a≠0)</text>
      <line x1="40" y1="35" x2="220" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <line x1="130" y1="15" x2="130" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="80" y="52" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>sol taraf</text>
        <text x="180" y="52" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_PRIMARY }}>sağ taraf</text>
      </g>
      <text x="130" y="72" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">iki tarafa AYNI işlem uygulanırsa denge bozulmaz</text>
      <text x="130" y="90" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>x = −b/a</text>
    </svg>
  );
}

/** 2 — Çözüm şablonu: 3x+5=20 adım adım. */
export function SolutionTemplateDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Denklem çözüm şablonu">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">3x + 5 = 20</text>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-lg">↓ sabit karşıya (işaret değişir)</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="58" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>3x = 15</text>
      </g>
      <text x="130" y="76" textAnchor="middle" className="fill-current text-lg">↓ katsayıya böl</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="96" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>x = 5</text>
      </g>
    </svg>
  );
}

/** 3 — Kesirli denklem: x/2+x/3=10, EKOK ile kesirlerden kurtulma. */
export function FractionalEquationDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Kesirli denklem çözümü">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">x/2 + x/3 = 10</text>
      <text x="130" y="38" textAnchor="middle" className="fill-current text-lg">↓ EKOK(2,3)=6 ile çarp</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="58" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>3x + 2x = 60</text>
      </g>
      <text x="130" y="76" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">sağ taraf (10) da 6 ile çarpılmalı</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="96" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>5x = 60 → x = 12</text>
      </g>
    </svg>
  );
}

/** 4 — Taraf değiştirme vs bölme: toplananlar işaret değiştirir, çarpanlar bölünür. */
export function SignFlipVsDivideDiagram() {
  return (
    <svg viewBox="0 0 260 105" className="h-auto w-full max-w-sm text-foreground" aria-label="Taraf değiştirme ve bölme farkı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          3x + 5 = 20 → 3x = 20 − 5
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">TOPLANAN (+5) karşıya İŞARET DEĞİŞTİREREK geçer</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          3x = 15 → x = 15 / 3
        </text>
      </g>
      <text x="130" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">ÇARPAN (3) karşıya BÖLÜNEREK geçer, işaret değişmez</text>
    </svg>
  );
}

/** 5 — Çözüm sayısı analizi: ax=b üç durum. */
export function SolutionCountDiagram() {
  return (
    <svg viewBox="0 0 260 110" className="h-auto w-full max-w-sm text-foreground" aria-label="Çözüm sayısı analizi">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">ax = b</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="40" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_SUCCESS }}>a≠0 → TEK çözüm (x=b/a)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="62" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_DANGER }}>a=0, b≠0 → ÇÖZÜM YOK (0=b, imkansız)</text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="84" textAnchor="middle" className="text-xs font-medium" style={{ fill: TEACH_WARNING }}>a=0, b=0 → SONSUZ çözüm (her x)</text>
      </g>
      <text x="130" y="102" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">b&apos;nin sıfır olup olmaması ikinci durumu ayırır</text>
    </svg>
  );
}

/** 6 — Çözümsüz vs sonsuz çözüm: 0=b ile 0=0 karşılaştırması. */
export function NoSolutionVsInfiniteDiagram() {
  return (
    <svg viewBox="0 0 260 95" className="h-auto w-full max-w-sm text-foreground" aria-label="Çözümsüz ve sonsuz çözüm ayrımı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_DANGER }}>
          0 = 5 → ÇÖZÜMSÜZ
        </text>
      </g>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">hiçbir x, 0&apos;ı 5 yapamaz</text>
      <line x1="20" y1="55" x2="240" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          0 = 0 → SONSUZ ÇÖZÜM
        </text>
      </g>
      <text x="130" y="92" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">her x için doğru — ikisi de a=0 durumu, b ayırt eder</text>
    </svg>
  );
}

/** 7 — İki bilinmeyenli sistem: yok etme yöntemi. */
export function SystemEliminationDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Sistem çözümü: yok etme">
      <text x="130" y="18" textAnchor="middle" className="fill-current text-sm">x + y = 10</text>
      <text x="130" y="36" textAnchor="middle" className="fill-current text-sm">x − y = 4</text>
      <line x1="60" y1="44" x2="200" y2="44" stroke="currentColor" strokeWidth="1" />
      <text x="130" y="42" textAnchor="middle" className="fill-current text-lg">+</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          2x = 14 (y&apos;ler birbirini götürdü)
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          x = 7, y = 3
        </text>
      </g>
    </svg>
  );
}

/** 8 — Sözel çeviri sıralama tuzağı: "3 katının 5 fazlası" vs "5 fazlasının 3 katı". */
export function VerbalTranslationTrapDiagram() {
  return (
    <svg viewBox="0 0 280 105" className="h-auto w-full max-w-md text-foreground" aria-label="Sözel çeviri sıralama tuzağı">
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="25" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_PRIMARY }}>
          &quot;3 katının 5 fazlası&quot; = 3x + 5
        </text>
      </g>
      <text x="140" y="42" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">önce katla (3x), sonra ekle (+5)</text>
      <line x1="20" y1="55" x2="260" y2="55" stroke="currentColor" strokeWidth="0.5" />
      <g className={HOVER_HIGHLIGHT}>
        <text x="140" y="78" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_WARNING }}>
          &quot;5 fazlasının 3 katı&quot; = 3(x + 5)
        </text>
      </g>
      <text x="140" y="95" textAnchor="middle" className="fill-current text-[10px] text-muted-foreground">önce ekle (x+5), sonra katla — parantez zorunlu</text>
    </svg>
  );
}

/** 9 — Denklemi ölçekleme: x bulmadan istenen ifadeye gitme. */
export function EquationScalingDiagram() {
  return (
    <svg viewBox="0 0 260 100" className="h-auto w-full max-w-sm text-foreground" aria-label="Denklemi ölçekleme tekniği">
      <text x="130" y="20" textAnchor="middle" className="fill-current text-sm">2x + 3 = 11, istenen: 4x+6</text>
      <text x="130" y="42" textAnchor="middle" className="fill-current text-lg">↓ tüm denklemi 2 ile çarp</text>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="65" textAnchor="middle" className="text-sm font-medium" style={{ fill: TEACH_PRIMARY }}>
          2(2x+3) = 2·11
        </text>
      </g>
      <g className={HOVER_HIGHLIGHT}>
        <text x="130" y="88" textAnchor="middle" className="text-sm font-semibold" style={{ fill: TEACH_SUCCESS }}>
          4x + 6 = 22 (x hiç bulunmadı)
        </text>
      </g>
    </svg>
  );
}
