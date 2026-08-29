/**
 * COG-01 harita sahneleri — Atlas Teaching System üzerine kurulu, WebGL'siz.
 *
 * NEDEN MapLibre DEĞİL: production makinesinde Chrome donanım hızlandırması
 * yok (`Microsoft Basic Render Driver` / WARP). Ölçüm sonucu: MapLibre canvas'ı
 * tamamen siyah render ediyor (örneklenen piksellerin tamamı #000) ve sahnelerin
 * çoğunda canvas hiç oluşmuyordu. Yani katmanlar "kodda vardı" ama ekranda
 * hiçbir zaman görünmedi. Bu dosya bunun yerine `atlas/base-maps.ts`'teki
 * gerçek, lisanslı base map'leri SVG `<image>` olarak kullanır ve tüm öğretim
 * işaretlerini `atlas/projection.ts`'teki gerçek enlem/boylam projeksiyonuyla
 * üretir — hiç WebGL'e dokunmadan.
 *
 * Eğitim doğruluk kaynağı: docs/content/cografya/COG-01-turkiyenin-cografi-konumu.md
 * Buradaki hiçbir etiket kaynak dışı bilgi eklemez; hepsi konu içeriğinde geçen
 * ifadelerdir.
 */

import { BASE_MAPS, type BaseMapSource } from "@/app/(app)/notlar/lesson/diagrams/atlas/base-maps";
import { TURKEY_BORDER_MAIN, TURKEY_BORDER_THRACE } from "@/app/(app)/notlar/lesson/diagrams/atlas/turkey-border";
import type { MapSceneKind } from "./types";

/** [lon, lat] — GeoJSON sırası. */
export type LonLat = [number, number];

/** Codex COG-01 paleti — bu dosya renk üretmez, mevcut tasarım tokenlarını kullanır. */
export const LIME = "#d7ff6d";
export const CORAL = "#eb7657";
export const SEA = "#74ddf2";
export const GOLD = "#ffcf83";
export const PAPER = "#f6f4ed";

/** Coğrafi pencere; piksel viewBox'a projeksiyonla çevrilir. */
export interface GeoWindow {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}

export type Mark =
  | { t: "line"; id: string; from: LonLat; to: LonLat; color: string; width?: number; dashed?: boolean }
  | { t: "path"; id: string; pts: LonLat[]; color: string; width?: number; dashed?: boolean }
  | { t: "poly"; id: string; pts: LonLat[]; fill?: string; opacity?: number; stroke?: string; width?: number }
  | { t: "dot"; id: string; at: LonLat; color: string; r?: number }
  | { t: "label"; id: string; at: LonLat; text: string; color: string; size?: number; dy?: number };

export interface Step {
  /** Adım süresi (ms). */
  d: number;
  /** Bu adımda ortaya çıkan işaretler. */
  marks?: Mark[];
  /** true ise bu adımdaki line/path işaretleri soldan sağa çizilir. */
  draw?: boolean;
  /** Bu adım boyunca kameranın gideceği hedef pencere. */
  view?: GeoWindow;
}

export interface SceneSpec {
  baseMap: BaseMapSource;
  /** Açılış kamerası. */
  view: GeoWindow;
  steps: Step[];
}

const turkeyRing = (points: ReadonlyArray<{ lat: number; lon: number }>): LonLat[] =>
  points.map((p) => [p.lon, p.lat]);

const TR_MAIN = turkeyRing(TURKEY_BORDER_MAIN);
const TR_THRACE = turkeyRing(TURKEY_BORDER_THRACE);

/** Türkiye'nin matematik konum kutusu (36-42K / 26-45D). */
const BOX_W = 26;
const BOX_E = 45;
const BOX_S = 36;
const BOX_N = 42;

const RELIEF = BASE_MAPS["turkiye-relief"];
const WORLD = BASE_MAPS["dunya-continents"];

/**
 * Türkiye odaklı sahnelerin ortak penceresi: rölyef kaynağının tam kapsamı
 * (25.4-45.0 D / 35.5-42.5 K) + %4 pay. Karadeniz, Ege, Akdeniz ve güney/doğu
 * komşuları görünür kalır; Türkiye kutuya sıkışmaz.
 */
const TR_VIEW: GeoWindow = { lonMin: 24.6, lonMax: 45.8, latMin: 35.2, latMax: 42.8 };

/** Boğazlar sahnesinin açılışı — Marmara ve iki boğaz yakın plan. */
const STRAIT_VIEW_NEAR: GeoWindow = { lonMin: 25.0, lonMax: 33.2, latMin: 38.6, latMax: 43.0 };

const turkeyOutline = (idPrefix: string, color = LIME, width = 2.2): Mark[] => [
  { t: "poly", id: `${idPrefix}-main`, pts: TR_MAIN, fill: color, opacity: 0.14, stroke: color, width },
  { t: "poly", id: `${idPrefix}-thrace`, pts: TR_THRACE, fill: color, opacity: 0.14, stroke: color, width },
];

/* ------------------------------------------------------------------ */
/* Sahneler                                                            */
/* ------------------------------------------------------------------ */

/** 00 — Hero: tüm dünyadan Türkiye'ye kontrollü yaklaşma. */
const world: SceneSpec = {
  baseMap: WORLD,
  view: { lonMin: -180, lonMax: 180, latMin: -90, latMax: 90 },
  steps: [
    // Dünya görünümünde bekle — öğrenci nereden başladığını görsün.
    { d: 900 },
    // Yavaş kamera: dünya → Türkiye çevresi.
    { d: 5000, view: { lonMin: 12, lonMax: 58, latMin: 27, latMax: 51 } },
    { d: 400 },
    // Türkiye ancak yaklaşınca belirir.
    { d: 1200, draw: true, marks: turkeyOutline("world-tr", LIME, 1.6) },
    { d: 800, marks: [{ t: "label", id: "world-tr-label", at: [35.15, 39], text: "TÜRKİYE", color: LIME, size: 13 }] },
  ],
};

/** 01 — Matematik konum: 36K / 42K / 26D / 45D. */
const math: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [
    { d: 500 },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "l-36k", from: [BOX_W, BOX_S], to: [BOX_E, BOX_S], color: LIME, width: 2.4 },
        { t: "label", id: "lb-36k", at: [BOX_E, BOX_S], text: "36°K", color: LIME, dy: -10 },
      ],
    },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "l-42k", from: [BOX_W, BOX_N], to: [BOX_E, BOX_N], color: LIME, width: 2.4 },
        { t: "label", id: "lb-42k", at: [BOX_E, BOX_N], text: "42°K", color: LIME, dy: -10 },
      ],
    },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "l-26d", from: [BOX_W, BOX_S], to: [BOX_W, BOX_N], color: CORAL, width: 2.4 },
        { t: "label", id: "lb-26d", at: [BOX_W, BOX_N], text: "26°D", color: CORAL, dy: -10 },
      ],
    },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "l-45d", from: [BOX_E, BOX_S], to: [BOX_E, BOX_N], color: CORAL, width: 2.4 },
        { t: "label", id: "lb-45d", at: [BOX_W + 0.2, BOX_S], text: "45°D", color: CORAL, dy: 16 },
      ],
    },
    {
      d: 900,
      marks: [
        {
          t: "poly",
          id: "coord-area",
          pts: [
            [BOX_W, BOX_S],
            [BOX_E, BOX_S],
            [BOX_E, BOX_N],
            [BOX_W, BOX_N],
          ],
          fill: LIME,
          opacity: 0.16,
        },
      ],
    },
    {
      d: 800,
      marks: [
        { t: "label", id: "coord-sum", at: [35.15, 39.1], text: "36°–42° K / 26°–45° D", color: PAPER, size: 13 },
      ],
    },
  ],
};

/** 02 — Enlemin sonuçları: güneyden kuzeye. */
const latitude: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [
    { d: 500 },
    { d: 900, draw: true, marks: turkeyOutline("lat-tr", LIME, 1.8) },
    {
      d: 800,
      marks: [{ t: "label", id: "lat-south", at: [31.2, 36.3], text: "Güney", color: GOLD, size: 12 }],
    },
    {
      d: 1600,
      draw: true,
      marks: [{ t: "line", id: "lat-flow", from: [33.5, 36.3], to: [33.5, 42], color: CORAL, width: 3 }],
    },
    {
      d: 800,
      marks: [{ t: "label", id: "lat-north", at: [33.5, 42.2], text: "Kuzey", color: PAPER, size: 12 }],
    },
    {
      d: 900,
      marks: [
        {
          t: "label",
          id: "lat-rule",
          at: [38.6, 37.4],
          text: "Kuzeye gidildikçe sıcaklık genel olarak azalır",
          color: PAPER,
          size: 11,
        },
      ],
    },
  ],
};

/** 03 — Boylamın sonuçları: 26D, 45D, 19°, 76 dakika. */
const longitude: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [
    { d: 500 },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "lon-west", from: [BOX_W, BOX_S], to: [BOX_W, BOX_N], color: CORAL, width: 2.8 },
        { t: "label", id: "lon-west-lb", at: [BOX_W, BOX_N], text: "26°D", color: CORAL, dy: -10 },
      ],
    },
    { d: 500 },
    {
      d: 1400,
      draw: true,
      marks: [
        { t: "line", id: "lon-east", from: [BOX_E, BOX_S], to: [BOX_E, BOX_N], color: GOLD, width: 2.8 },
        { t: "label", id: "lon-east-lb", at: [BOX_E, BOX_N], text: "45°D", color: GOLD, dy: -10 },
      ],
    },
    { d: 500 },
    {
      d: 1300,
      draw: true,
      marks: [{ t: "line", id: "lon-link", from: [BOX_W, 39.2], to: [BOX_E, 39.2], color: LIME, width: 2.4, dashed: true }],
    },
    {
      d: 800,
      marks: [{ t: "label", id: "lon-diff", at: [35.5, 39.2], text: "19°", color: LIME, size: 16, dy: -12 }],
    },
    {
      d: 800,
      marks: [{ t: "label", id: "lon-mult", at: [35.5, 38.6], text: "19° × 4 dakika", color: GOLD, size: 12 }],
    },
    {
      d: 900,
      marks: [
        { t: "label", id: "lon-result", at: [35.5, 37.8], text: "76 dakika", color: PAPER, size: 16 },
        { t: "label", id: "lon-dir", at: [35.5, 37.1], text: "Doğuda yerel saat ileri", color: GOLD, size: 11 },
      ],
    },
  ],
};

/** 04 — Özel konum: üç kıtanın kavşağı. */
const special: SceneSpec = {
  baseMap: WORLD,
  view: { lonMin: -32, lonMax: 96, latMin: -6, latMax: 62 },
  steps: [
    { d: 600 },
    { d: 1000, draw: true, marks: turkeyOutline("sp-tr", LIME, 1.2) },
    { d: 700, marks: [{ t: "label", id: "sp-tr-lb", at: [35.15, 39], text: "Türkiye", color: LIME, size: 12, dy: -12 }] },
    {
      d: 1000,
      draw: true,
      marks: [
        { t: "line", id: "sp-eu", from: [35.15, 39], to: [13, 49], color: CORAL, width: 1.8 },
        { t: "dot", id: "sp-eu-d", at: [13, 49], color: CORAL, r: 4 },
        { t: "label", id: "sp-eu-lb", at: [13, 49], text: "Avrupa", color: PAPER, size: 12, dy: -10 },
      ],
    },
    {
      d: 1000,
      draw: true,
      marks: [
        { t: "line", id: "sp-as", from: [35.15, 39], to: [66, 40], color: CORAL, width: 1.8 },
        { t: "dot", id: "sp-as-d", at: [66, 40], color: CORAL, r: 4 },
        { t: "label", id: "sp-as-lb", at: [66, 40], text: "Asya", color: PAPER, size: 12, dy: -10 },
      ],
    },
    {
      d: 1000,
      draw: true,
      marks: [
        { t: "line", id: "sp-af", from: [35.15, 39], to: [22, 14], color: CORAL, width: 1.8 },
        { t: "dot", id: "sp-af-d", at: [22, 14], color: CORAL, r: 4 },
        { t: "label", id: "sp-af-lb", at: [22, 14], text: "Afrika", color: PAPER, size: 12, dy: -10 },
      ],
    },
    {
      d: 1100,
      marks: [
        {
          t: "label",
          id: "sp-sum",
          at: [35.15, 26],
          text: "Kıtalar arası geçiş ve bağlantı konumu",
          color: GOLD,
          size: 12,
        },
      ],
    },
  ],
};

/** 05 — Denizler: üç tarafı denizlerle çevrili + Marmara. */
const seas: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [
    { d: 500 },
    { d: 900, draw: true, marks: turkeyOutline("sea-tr", LIME, 1.8) },
    {
      d: 1000,
      marks: [
        { t: "dot", id: "sea-kd", at: [34.5, 42.1], color: SEA, r: 5 },
        { t: "label", id: "sea-kd-lb", at: [34.5, 42.1], text: "Karadeniz", color: SEA, size: 12, dy: -10 },
      ],
    },
    {
      d: 1000,
      marks: [
        { t: "dot", id: "sea-eg", at: [26.1, 38.4], color: SEA, r: 5 },
        { t: "label", id: "sea-eg-lb", at: [26.1, 38.4], text: "Ege Denizi", color: SEA, size: 12, dy: -10 },
      ],
    },
    {
      d: 1000,
      marks: [
        { t: "dot", id: "sea-ak", at: [33.4, 35.9], color: SEA, r: 5 },
        { t: "label", id: "sea-ak-lb", at: [33.4, 35.9], text: "Akdeniz", color: SEA, size: 12, dy: 16 },
      ],
    },
    {
      d: 1000,
      marks: [
        { t: "dot", id: "sea-mr", at: [28.1, 40.7], color: GOLD, r: 5 },
        { t: "label", id: "sea-mr-lb", at: [28.1, 40.7], text: "Marmara (iç deniz)", color: GOLD, size: 11, dy: -10 },
      ],
    },
  ],
};

/** 06 — Boğazlar: Karadeniz'den Akdeniz'e su yolu zinciri. */
const straits: SceneSpec = {
  baseMap: RELIEF,
  view: STRAIT_VIEW_NEAR,
  steps: [
    { d: 700 },
    {
      d: 900,
      marks: [
        { t: "dot", id: "st-kd", at: [30.5, 42.2], color: SEA, r: 5 },
        { t: "label", id: "st-kd-lb", at: [30.5, 42.2], text: "Karadeniz", color: SEA, size: 12, dy: -10 },
      ],
    },
    {
      d: 1300,
      draw: true,
      marks: [{ t: "path", id: "st-p1", pts: [[30.5, 42.2], [29.6, 41.5], [29.03, 41.05]], color: SEA, width: 3 }],
    },
    {
      d: 900,
      marks: [
        { t: "dot", id: "st-ist", at: [29.03, 41.05], color: CORAL, r: 5 },
        { t: "label", id: "st-ist-lb", at: [29.03, 41.05], text: "İstanbul Boğazı", color: PAPER, size: 12, dy: -10 },
      ],
    },
    {
      d: 1100,
      draw: true,
      marks: [{ t: "path", id: "st-p2", pts: [[29.03, 41.05], [28.6, 40.8], [27.5, 40.6]], color: SEA, width: 3 }],
    },
    {
      d: 900,
      marks: [
        { t: "dot", id: "st-mr", at: [27.5, 40.6], color: SEA, r: 5 },
        { t: "label", id: "st-mr-lb", at: [27.5, 40.6], text: "Marmara Denizi", color: SEA, size: 12, dy: 16 },
      ],
    },
    {
      d: 1100,
      draw: true,
      view: { lonMin: 24.8, lonMax: 34.6, latMin: 37.4, latMax: 43.0 },
      marks: [{ t: "path", id: "st-p3", pts: [[27.5, 40.6], [26.7, 40.4], [26.15, 40.15]], color: SEA, width: 3 }],
    },
    {
      d: 900,
      marks: [
        { t: "dot", id: "st-ck", at: [26.15, 40.15], color: CORAL, r: 5 },
        { t: "label", id: "st-ck-lb", at: [26.15, 40.15], text: "Çanakkale Boğazı", color: PAPER, size: 12, dy: -10 },
      ],
    },
    {
      d: 1100,
      draw: true,
      view: { lonMin: 24.6, lonMax: 38.0, latMin: 35.3, latMax: 43.0 },
      marks: [{ t: "path", id: "st-p4", pts: [[26.15, 40.15], [25.9, 39.4], [26.0, 38.6]], color: SEA, width: 3 }],
    },
    {
      d: 800,
      marks: [
        { t: "dot", id: "st-eg", at: [26.0, 38.6], color: SEA, r: 5 },
        { t: "label", id: "st-eg-lb", at: [26.0, 38.6], text: "Ege Denizi", color: SEA, size: 12, dy: -10 },
      ],
    },
    {
      d: 1400,
      draw: true,
      marks: [{ t: "path", id: "st-p5", pts: [[26.0, 38.6], [27.6, 37.2], [30.0, 36.2], [32.0, 35.9]], color: SEA, width: 3 }],
    },
    {
      d: 900,
      marks: [
        { t: "dot", id: "st-ak", at: [32.0, 35.9], color: SEA, r: 5 },
        { t: "label", id: "st-ak-lb", at: [32.0, 35.9], text: "Akdeniz", color: SEA, size: 12, dy: 16 },
      ],
    },
  ],
};

/** 07 — Kara komşuları: batı / doğu / güney grupları. */
const NEIGHBOR_STEPS: Array<{ group: string; color: string; at: LonLat; edge: LonLat; name: string }> = [
  { group: "bati", color: LIME, name: "Yunanistan", at: [24.0, 40.6], edge: [26.2, 41.0] },
  { group: "bati", color: LIME, name: "Bulgaristan", at: [25.6, 42.3], edge: [26.6, 41.9] },
  { group: "dogu", color: CORAL, name: "Gürcistan", at: [42.6, 42.2], edge: [41.8, 41.5] },
  { group: "dogu", color: CORAL, name: "Ermenistan", at: [44.9, 40.4], edge: [43.9, 40.6] },
  { group: "dogu", color: CORAL, name: "Nahçıvan", at: [45.3, 39.3], edge: [44.6, 39.5] },
  { group: "dogu", color: CORAL, name: "İran", at: [45.3, 38.0], edge: [44.4, 38.5] },
  { group: "guney", color: GOLD, name: "Irak", at: [43.6, 36.4], edge: [43.2, 37.2] },
  { group: "guney", color: GOLD, name: "Suriye", at: [38.4, 35.9], edge: [38.6, 36.7] },
];

const neighbors: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [
    { d: 500 },
    { d: 900, draw: true, marks: turkeyOutline("nb-tr", LIME, 1.8) },
    ...NEIGHBOR_STEPS.map<Step>((n, index) => ({
      d: index === 0 || NEIGHBOR_STEPS[index - 1]?.group !== n.group ? 900 : 650,
      draw: true,
      marks: [
        { t: "line", id: `nb-e-${n.name}`, from: n.edge, to: n.at, color: n.color, width: 1.8 },
        { t: "dot", id: `nb-d-${n.name}`, at: n.at, color: n.color, r: 4 },
        { t: "label", id: `nb-l-${n.name}`, at: n.at, text: n.name, color: PAPER, size: 11, dy: -9 },
      ],
    })),
  ],
};

/** Final görev haritası — animasyon yok, öğrenci kendisi tıklayarak bulur. */
const finalTask: SceneSpec = {
  baseMap: RELIEF,
  view: TR_VIEW,
  steps: [{ d: 600, draw: true, marks: turkeyOutline("ft-tr", LIME, 1.6) }],
};

export const SCENES: Record<MapSceneKind, SceneSpec> = {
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

export function sceneDuration(scene: SceneSpec): number {
  return scene.steps.reduce((total, step) => total + step.d, 0);
}
