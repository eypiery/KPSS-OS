/**
 * COG-01 öğretim katmanı — sahne zaman çizelgeleri.
 *
 * MİMARİ AYRIM (bkz. globe-test teşhisi):
 *   Base map  → MapLibre + MapTiler (gerçek 3D globe / uydu) KORUNUR.
 *   Teaching  → burada tanımlanan işaretler, `map.project(lngLat)` ile
 *               ekran koordinatına çevrilip React SVG olarak çizilir.
 *
 * Neden ayrıldı: WARP (yazılım render) altında ilk görünür frame ~8.1 saniye
 * sürüyor ve MapLibre custom layer'ları öğretim için güvenilir bir görünürlük
 * garantisi vermiyordu. DOM/SVG katmanı bu riskten tamamen bağımsızdır ve
 * `map.project()` sayesinde coğrafi olarak haritaya bağlı kalır — sabit
 * yüzde/piksel koordinatı YOKTUR.
 *
 * Eğitim doğruluk kaynağı:
 *   docs/content/cografya/COG-01-turkiyenin-cografi-konumu.md
 * Buradaki hiçbir etiket kaynak dışı bilgi eklemez.
 */

import { TURKEY_BORDER_MAIN, TURKEY_BORDER_THRACE } from "@/app/(app)/notlar/lesson/diagrams/atlas/turkey-border";
import type { MapSceneKind } from "./types";

/** [lng, lat] */
export type LngLat = [number, number];

/** Codex COG-01 paleti — yeni renk üretilmez. */
export const LIME = "#d7ff6d";
export const CORAL = "#eb7657";
export const SEA = "#74ddf2";
export const GOLD = "#ffcf83";
export const PAPER = "#f6f4ed";

/**
 * Etiket yerleşimi. Dar alanlarda (özellikle boğazlar hattı) "hepsi noktanın
 * üstünde" yaklaşımı yazıları iç içe sokuyordu; bu yüzden her etiket kendi
 * yönünü ve gerekiyorsa bağlayıcı çizgisini taşır.
 */
export interface LabelPlacement {
  /** Yatay kaydırma (ekran px). Negatif = sola. */
  dx?: number;
  /** Dikey kaydırma (ekran px). Negatif = yukarı. */
  dy?: number;
  /** Yazının hangi ucundan hizalanacağı. */
  anchor?: "start" | "middle" | "end";
  /** Etiket noktadan uzağa taşındıysa ince bir bağlayıcı çizgi çizilir. */
  leader?: boolean;
}

export type Mark =
  | { t: "path"; id: string; pts: LngLat[]; color: string; width?: number; dashed?: boolean; closed?: boolean; fill?: string; fillOpacity?: number }
  | { t: "dot"; id: string; at: LngLat; color: string; r?: number }
  | ({ t: "label"; id: string; at: LngLat; text: string; color: string; size?: number } & LabelPlacement);

export interface CameraMove {
  center: LngLat;
  zoom: number;
  duration: number;
}

export interface Step {
  /** Adım süresi (ms). */
  d: number;
  /** Bu adımda ortaya çıkan işaretler. `path` işaretleri her zaman uçtan uca çizilir. */
  marks?: Mark[];
  /** Bu adımın başında tetiklenen kamera hareketi. */
  camera?: CameraMove;
}

export interface TeachingScene {
  steps: Step[];
  /** Globe projeksiyonu — arka yüzdeki işaretler gizlenir. */
  globe?: boolean;
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

const ring = (points: ReadonlyArray<{ lat: number; lon: number }>): LngLat[] =>
  points.map((point) => [point.lon, point.lat]);

const TR_MAIN = ring(TURKEY_BORDER_MAIN);
const TR_THRACE = ring(TURKEY_BORDER_THRACE);

/** Uzun mesafeli çizgiler globe'da eğrilsin diye ara noktalara bölünür. */
export function interpolate(from: LngLat, to: LngLat, steps = 40): LngLat[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as LngLat;
  });
}

/*
 * SEKANS YARDIMCILARI
 *
 * Kural: her işaret kendi adımında ilerler. Aynı adımda çizgi + etiket
 * bulunursa ikisi aynı `p` ile animasyon yapar ve etiket çizgi daha yoldayken
 * belirir — istenen "işaretçi → çizgi akışı → etiket" sırası bozulur. Bu
 * yüzden aşağıdaki yardımcılar her aşamayı ayrı adıma böler.
 */

/** Türkiye sınırı: ana kütle çizilir, hemen ardından Trakya — tek akış hissi. */
const turkeySteps = (prefix: string, color = LIME, width = 2.4, mainMs = 1200, thraceMs = 600): Step[] => [
  {
    d: mainMs,
    marks: [{ t: "path", id: `${prefix}-main`, pts: TR_MAIN, color, width, closed: true, fill: color, fillOpacity: 0.16 }],
  },
  {
    d: thraceMs,
    marks: [{ t: "path", id: `${prefix}-thrace`, pts: TR_THRACE, color, width, closed: true, fill: color, fillOpacity: 0.16 }],
  },
];

/** Önce nokta büyür, sonra kısa payla etiketi kendi yerleşimine kayarak gelir. */
const markerSteps = (
  id: string,
  at: LngLat,
  color: string,
  label: string,
  options: LabelPlacement & { size?: number; r?: number; dotMs?: number; labelMs?: number; labelColor?: string } = {},
): Step[] => [
  { d: options.dotMs ?? 280, marks: [{ t: "dot", id: `${id}-d`, at, color, r: options.r ?? 6 }] },
  {
    d: options.labelMs ?? 400,
    marks: [
      {
        t: "label",
        id: `${id}-l`,
        at,
        text: label,
        color: options.labelColor ?? color,
        size: options.size ?? 12,
        dx: options.dx,
        dy: options.dy ?? -13,
        anchor: options.anchor,
        leader: options.leader,
      },
    ],
  },
];

/** Çizgi uçtan uca akar, kısa bir pay sonra etiketi belirir. */
const edgeSteps = (
  id: string,
  pts: LngLat[],
  color: string,
  label: ({ text: string; at: LngLat; size?: number; color?: string } & LabelPlacement) | null,
  options: { drawMs?: number; width?: number; dashed?: boolean; gapMs?: number; labelMs?: number } = {},
): Step[] => {
  const steps: Step[] = [
    {
      d: options.drawMs ?? 900,
      marks: [{ t: "path", id, pts, color, width: options.width ?? 2.6, dashed: options.dashed }],
    },
  ];
  if (label) {
    steps.push({ d: options.gapMs ?? 140 });
    steps.push({
      d: options.labelMs ?? 420,
      marks: [
        {
          t: "label",
          id: `${id}-l`,
          at: label.at,
          text: label.text,
          color: label.color ?? color,
          size: label.size ?? 12,
          dx: label.dx,
          dy: label.dy ?? -12,
          anchor: label.anchor,
          leader: label.leader,
        },
      ],
    });
  }
  return steps;
};

/** Matematik konum kutusu: 36°–42° K / 26°–45° D. */
const W = 26;
const E = 45;
const S = 36;
const N = 42;

/* ------------------------------------------------------------------ */
/* Sahneler                                                            */
/* ------------------------------------------------------------------ */

/**
 * 00 — Hero: düz (2D) uydu haritası.
 *
 * Geniş kadrajdan başlayıp Türkiye'ye yavaşça yaklaşan bir giriş animasyonu;
 * 3D küre, tilt ve perspektif YOK. Kamera aynı zamanda kuzeyden güneye
 * iniyor, böylece "yukarıdan yaklaşma" hissi veriyor. Türkiye vurgusu ve
 * etiketi ancak yaklaşma bittikten sonra beliriyor.
 */
const world: TeachingScene = {
  steps: [
    // Geniş kadrajda kısa bekleme — öğrenci nereden başladığını görsün.
    { d: 600 },
    // Yaklaşma: ~4.4 sn. Final kadrajda Türkiye hero'nun ana görseli olacak
    // kadar büyük ama tamamı çerçevede kalır (bkz. zoom 5.35).
    { d: 4600, camera: { center: [36.3, 39], zoom: 5.35, duration: 4400 } },
    // Kamera oturana kadar pay bırak — sınır/etiket zoom biterken değil,
    // bittikten SONRA zarifçe belirsin.
    { d: 800 },
    ...turkeySteps("hero-tr", LIME, 2.6, 1400, 700),
    { d: 160 },
    { d: 700, marks: [{ t: "label", id: "hero-tr-label", at: [35.15, 39], text: "TÜRKİYE", color: LIME, size: 14 }] },
  ],
};

/**
 * 01 — Matematik konum. Kutunun dört kenarı SIRAYLA çizilir (güney → kuzey →
 * batı → doğu); her kenarın etiketi ancak o kenar hedefe vardıktan sonra gelir.
 * Dolgu ve özet, çerçeve tamamlandıktan sonra belirir.
 */
const math: TeachingScene = {
  steps: [
    { d: 500 },
    ...edgeSteps("m-36k", interpolate([W, S], [E, S]), LIME, { text: "36°K", at: [E, S], dy: 18, dx: -6, anchor: "end" }),
    { d: 160 },
    ...edgeSteps("m-42k", interpolate([W, N], [E, N]), LIME, { text: "42°K", at: [E, N], dy: -12, dx: -6, anchor: "end" }),
    { d: 160 },
    ...edgeSteps("m-26d", interpolate([W, S], [W, N]), CORAL, { text: "26°D", at: [W, N], dy: -12, dx: 6, anchor: "start" }, { drawMs: 800 }),
    { d: 160 },
    ...edgeSteps("m-45d", interpolate([E, S], [E, N]), CORAL, { text: "45°D", at: [E, N - 1.2], dy: -12, dx: -6, anchor: "end" }, { drawMs: 800 }),
    { d: 220 },
    {
      d: 800,
      marks: [
        {
          t: "path",
          id: "m-box",
          pts: [[W, S], [E, S], [E, N], [W, N]],
          color: LIME,
          width: 1.6,
          closed: true,
          fill: LIME,
          fillOpacity: 0.18,
        },
      ],
    },
    { d: 180 },
    {
      d: 600,
      marks: [{ t: "label", id: "m-sum", at: [35.5, 39.2], text: "36°–42° K / 26°–45° D", color: PAPER, size: 13 }],
    },
  ],
};

/** 02 — Enlemin sonuçları. */
const latitude: TeachingScene = {
  steps: [
    { d: 500 },
    ...turkeySteps("lat-tr", LIME, 2.2),
    { d: 200 },
    { d: 420, marks: [{ t: "label", id: "lat-s", at: [32.6, 36.3], text: "Güney", color: GOLD, size: 12, dy: 16 }] },
    { d: 160 },
    // Güneyden kuzeye akan öğretim çizgisi.
    ...edgeSteps(
      "lat-flow",
      interpolate([32.6, 36.4], [32.6, 41.9]),
      CORAL,
      { text: "Kuzey", at: [32.6, 42.1], dy: -12, color: PAPER },
      { drawMs: 1200, width: 3.2 },
    ),
    { d: 220 },
    {
      d: 700,
      marks: [
        {
          t: "label",
          id: "lat-rule",
          at: [38.4, 37.6],
          text: "Kuzeye gidildikçe sıcaklık genel olarak azalır",
          color: PAPER,
          size: 11,
        },
      ],
    },
  ],
};

/** 03 — Boylamın sonuçları. */
const longitude: TeachingScene = {
  steps: [
    { d: 500 },
    ...edgeSteps("g-26", interpolate([W, S], [W, N]), CORAL, { text: "26°D", at: [W, N], dy: -12, dx: 6, anchor: "start" }, { drawMs: 850, width: 3 }),
    { d: 200 },
    ...edgeSteps("g-45", interpolate([E, S], [E, N]), GOLD, { text: "45°D", at: [E, N], dy: -12, dx: -6, anchor: "end" }, { drawMs: 850, width: 3 }),
    { d: 220 },
    // İki meridyeni bağlayan öğretim çizgisi soldan sağa akar.
    {
      d: 1100,
      marks: [{ t: "path", id: "g-link", pts: interpolate([W, 39.3], [E, 39.3]), color: LIME, width: 2.4, dashed: true }],
    },
    { d: 160 },
    { d: 500, marks: [{ t: "label", id: "g-diff", at: [35.5, 39.3], text: "19°", color: LIME, size: 17, dy: -14 }] },
    { d: 460, marks: [{ t: "label", id: "g-mult", at: [35.5, 38.2], text: "19° × 4 dakika", color: GOLD, size: 12 }] },
    { d: 520, marks: [{ t: "label", id: "g-res", at: [35.5, 37.2], text: "76 dakika", color: PAPER, size: 17 }] },
    {
      d: 520,
      marks: [{ t: "label", id: "g-dir", at: [35.5, 36.35], text: "Doğuda yerel saat ileri", color: GOLD, size: 11 }],
    },
  ],
};

/** 04 — Özel konum (globe korunur). */
const CONTINENTS: Array<{ id: string; label: string; at: LngLat }> = [
  { id: "eu", label: "Avrupa", at: [13, 50] },
  { id: "as", label: "Asya", at: [68, 42] },
  { id: "af", label: "Afrika", at: [21, 12] },
];

const special: TeachingScene = {
  globe: true,
  steps: [
    { d: 600 },
    ...turkeySteps("sp-tr", LIME, 2.2, 1100, 550),
    { d: 160 },
    { d: 500, marks: [{ t: "label", id: "sp-tr-l", at: [35.15, 39], text: "Türkiye", color: LIME, size: 13 }] },
    // Her kıta: önce nokta, sonra kıtadan Türkiye'ye akan çizgi, en son etiket.
    ...CONTINENTS.flatMap<Step>((continent) => [
      { d: 260, marks: [{ t: "dot", id: `sp-${continent.id}-d`, at: continent.at, color: CORAL, r: 5 }] },
      {
        d: 900,
        marks: [
          { t: "path", id: `sp-${continent.id}`, pts: interpolate(continent.at, [35.15, 39]), color: CORAL, width: 2.2 },
        ],
      },
      { d: 130 },
      {
        d: 380,
        marks: [{ t: "label", id: `sp-${continent.id}-l`, at: continent.at, text: continent.label, color: PAPER, size: 12 }],
      },
      { d: 150 },
    ]),
    {
      d: 700,
      marks: [
        { t: "label", id: "sp-sum", at: [35.15, 30], text: "Kıtalar arası geçiş ve bağlantı konumu", color: GOLD, size: 12 },
      ],
    },
  ],
};

/** 05 — Denizler. */
const SEA_POINTS: Array<{ id: string; label: string; at: LngLat; color: string }> = [
  { id: "kd", label: "Karadeniz", at: [34.5, 42.4], color: SEA },
  { id: "eg", label: "Ege Denizi", at: [25.6, 38.4], color: SEA },
  { id: "ak", label: "Akdeniz", at: [32.5, 35.2], color: SEA },
  { id: "mr", label: "Marmara (iç deniz)", at: [28.1, 40.75], color: GOLD },
];

/**
 * Deniz etiketleri: Marmara adı uzun ve Ege'ye yakın düşüyor; sağa
 * hizalanarak ayrılır. Akdeniz alt kenara yapışmasın diye markerın altında.
 */
const SEA_LABEL_PLACES: LabelPlacement[] = [
  { dy: -14 }, // Karadeniz — üstte, açık deniz
  { dx: -12, dy: -4, anchor: "end" }, // Ege — solda
  { dy: 20 }, // Akdeniz — altta
  { dx: 12, dy: -4, anchor: "start", leader: true }, // Marmara (iç deniz) — sağda, bağlayıcılı
];

const seas: TeachingScene = {
  steps: [
    { d: 500 },
    ...turkeySteps("seas-tr", LIME, 2.2),
    { d: 200 },
    ...SEA_POINTS.flatMap<Step>((sea, index) => [
      ...markerSteps(`sea-${sea.id}`, sea.at, sea.color, sea.label, SEA_LABEL_PLACES[index]),
      { d: 170 },
    ]),
  ],
};

/**
 * 06 — Boğazlar: Karadeniz'den Akdeniz'e zincir.
 *
 * Her halka: önce varış noktasının işaretçisi/etiketi, sonra bir sonraki
 * segment uçtan uca akar. Segmentler üst üste binmez — biri tamamlanmadan
 * diğeri başlamaz.
 */
/*
 * ETİKET YERLEŞİMİ (bilinçli, manuel).
 *
 * İstanbul–Marmara–Çanakkale üçlüsü haritada ~45 px aralıklı; etiketleri
 * 100-115 px genişliğinde. Hepsi noktanın üstüne konunca kaçınılmaz olarak
 * iç içe giriyordu. Çözüm: üçünü FARKLI yönlere dağıtmak ve noktadan uzaklaşan
 * etiketleri ince bağlayıcı çizgiyle bağlamak.
 *
 *   Karadeniz        → sol-üst  (açık Karadeniz yüzeyi), bağlayıcılı
 *   İstanbul Boğazı  → SAĞ      (Anadolu tarafı), bağlayıcılı
 *   Marmara Denizi   → SOL      (Trakya/Ege tarafı), bağlayıcılı
 *   Çanakkale Boğazı → sol-ALT  (Ege açığı), bağlayıcılı
 *   Ege Denizi       → alt      (açık deniz)
 *   Akdeniz          → üst      (kutunun alt kenarına yapışmasın diye)
 *
 * Sonuçta dikey aralıklar ~30-59 px, yatay olarak sağ/sol ayrımı var; hiçbir
 * yazı diğeriyle ya da kutu kenarıyla temas etmiyor.
 */
const STRAIT_LEGS: Array<{
  id: string;
  to: LngLat;
  label: string;
  color: string;
  labelColor?: string;
  place: LabelPlacement;
  pts: LngLat[];
  drawMs: number;
}> = [
  {
    id: "s-ist",
    to: [29.03, 41.05],
    label: "İstanbul Boğazı",
    color: CORAL,
    labelColor: PAPER,
    place: { dx: 24, dy: -16, anchor: "start", leader: true },
    pts: [[30.2, 42.3], [29.6, 41.6], [29.03, 41.05]],
    drawMs: 1100,
  },
  {
    id: "s-mr",
    to: [27.6, 40.65],
    label: "Marmara Denizi",
    color: SEA,
    place: { dx: -24, dy: -2, anchor: "end", leader: true },
    pts: [[29.03, 41.05], [28.5, 40.85], [27.6, 40.65]],
    drawMs: 950,
  },
  {
    id: "s-ck",
    to: [26.15, 40.15],
    label: "Çanakkale Boğazı",
    color: CORAL,
    labelColor: PAPER,
    place: { dx: -24, dy: 24, anchor: "end", leader: true },
    pts: [[27.6, 40.65], [26.8, 40.4], [26.15, 40.15]],
    drawMs: 950,
  },
  {
    id: "s-eg",
    to: [25.9, 38.6],
    label: "Ege Denizi",
    color: SEA,
    /*
     * Ege markerının KUZEYİ (Çanakkale'den gelen segment) ve GÜNEYDOĞUSU
     * (Akdeniz'e giden segment) rota tarafından dolu. Altına konunca çizgi
     * yazının üstünden geçiyordu; bu yüzden etiket boş kalan SOL tarafa,
     * bağlayıcı çizgiyle taşındı.
     */
    place: { dx: -22, dy: 10, anchor: "end", leader: true },
    pts: [[26.15, 40.15], [25.8, 39.4], [25.9, 38.6]],
    drawMs: 1000,
  },
  {
    id: "s-ak",
    to: [31.8, 35.6],
    label: "Akdeniz",
    color: SEA,
    place: { dy: -14 },
    pts: [[25.9, 38.6], [27.4, 37.0], [29.8, 36.0], [31.8, 35.6]],
    drawMs: 1350,
  },
];

const straits: TeachingScene = {
  steps: [
    { d: 600 },
    ...markerSteps("s-kd", [30.2, 42.3], SEA, "Karadeniz", { dx: -20, dy: -14, anchor: "end", leader: true }),
    { d: 170 },
    ...STRAIT_LEGS.flatMap<Step>((leg) => [
      { d: leg.drawMs, marks: [{ t: "path", id: `${leg.id}-p`, pts: leg.pts, color: SEA, width: 3.2 }] },
      { d: 150 },
      ...markerSteps(leg.id, leg.to, leg.color, leg.label, { ...leg.place, size: 12, labelColor: leg.labelColor }),
      { d: 170 },
    ]),
  ],
};

/** 07 — Kara komşuları: batı → doğu → güney. */
const NEIGHBORS: Array<{ group: string; color: string; name: string; at: LngLat; edge: LngLat }> = [
  { group: "Batı", color: LIME, name: "Yunanistan", at: [24.2, 40.5], edge: [26.2, 41.0] },
  { group: "Batı", color: LIME, name: "Bulgaristan", at: [25.4, 42.5], edge: [26.6, 41.9] },
  { group: "Doğu", color: CORAL, name: "Gürcistan", at: [42.9, 42.3], edge: [41.8, 41.5] },
  { group: "Doğu", color: CORAL, name: "Ermenistan", at: [45.2, 40.5], edge: [43.9, 40.6] },
  { group: "Doğu", color: CORAL, name: "Nahçıvan", at: [45.6, 39.2], edge: [44.6, 39.5] },
  { group: "Doğu", color: CORAL, name: "İran", at: [46.0, 37.9], edge: [44.4, 38.5] },
  { group: "Güney", color: GOLD, name: "Irak", at: [43.8, 36.0], edge: [43.2, 37.2] },
  { group: "Güney", color: GOLD, name: "Suriye", at: [38.6, 35.4], edge: [38.6, 36.7] },
];

/**
 * 07 — Kara komşuları.
 *
 * Her komşu için sıra: ülke işaretçisi → ülkeden TÜRKİYE'YE doğru akan
 * bağlantı çizgisi → etiket. Komşular aynı anda değil, kısa stagger ile
 * birbiri ardına gelir; grup değişiminde (Batı→Doğu→Güney) pay biraz uzar.
 */
const neighbors: TeachingScene = {
  steps: [
    { d: 500 },
    ...turkeySteps("nb-tr", LIME, 2.2),
    { d: 200 },
    ...NEIGHBORS.flatMap<Step>((neighbor, index) => [
      { d: 240, marks: [{ t: "dot", id: `nb-${neighbor.name}-d`, at: neighbor.at, color: neighbor.color, r: 5 }] },
      {
        d: 600,
        marks: [
          {
            t: "path",
            id: `nb-${neighbor.name}`,
            pts: interpolate(neighbor.at, neighbor.edge, 12),
            color: neighbor.color,
            width: 2,
          },
        ],
      },
      { d: 120 },
      {
        d: 320,
        marks: [{ t: "label", id: `nb-${neighbor.name}-l`, at: neighbor.at, text: neighbor.name, color: PAPER, size: 11, dy: -12 }],
      },
      { d: NEIGHBORS[index + 1] && NEIGHBORS[index + 1].group !== neighbor.group ? 260 : 130 },
    ]),
  ],
};

/** Final görev — öğrenci kendisi bulur, öğretim animasyonu yok. */
const finalTask: TeachingScene = {
  steps: [{ d: 400 }, ...turkeySteps("ft-tr", LIME, 2, 1100, 550)],
};

export const TEACHING_SCENES: Record<MapSceneKind, TeachingScene> = {
  world,
  math,
  latitude,
  longitude,
  special,
  seas,
  straits,
  neighbors,
  "final-task": finalTask,
};

export function sceneDuration(scene: TeachingScene): number {
  return scene.steps.reduce((total, step) => total + step.d, 0);
}
