import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from "maplibre-gl";
import { TURKEY_BORDER_MAIN, TURKEY_BORDER_THRACE } from "@/app/(app)/notlar/lesson/diagrams/atlas/turkey-border";

type LngLat = [number, number];

const LIME = "#d7ff6d";
const CORAL = "#eb7657";
const SEA = "#74ddf2";
const GOLD = "#ffcf83";
const PAPER = "#f6f4ed";
const GREEN_DARK = "#10231f";

const TURKEY: LngLat = [35.15, 39];
const WEST: LngLat = [26, 39];
const EAST: LngLat = [45, 39];

const SEAS: Array<{ id: string; label: string; at: LngLat; link: LngLat }> = [
  { id: "karadeniz", label: "Karadeniz", at: [34.5, 42.2], link: [35.5, 41.3] },
  { id: "ege", label: "Ege Denizi", at: [25.8, 38.5], link: [27.2, 38.9] },
  { id: "akdeniz", label: "Akdeniz", at: [34, 35.6], link: [34.2, 36.4] },
  { id: "marmara", label: "Marmara", at: [28, 40.7], link: [28.7, 40.9] },
];

const CONTINENTS: Array<{ id: string; label: string; at: LngLat }> = [
  { id: "avrupa", label: "Avrupa", at: [13, 49] },
  { id: "asya", label: "Asya", at: [59, 38] },
  { id: "afrika", label: "Afrika", at: [19, 18] },
];

const NEIGHBOR_GROUPS: Array<{ id: string; label: string; color: string; points: Array<{ name: string; at: LngLat }> }> = [
  {
    id: "bati",
    label: "Bati",
    color: LIME,
    points: [
      { name: "Yunanistan", at: [23, 39] },
      { name: "Bulgaristan", at: [25.4, 42.5] },
    ],
  },
  {
    id: "dogu",
    label: "Dogu",
    color: CORAL,
    points: [
      { name: "Gurcistan", at: [42.2, 42] },
      { name: "Ermenistan", at: [44.7, 40.2] },
      { name: "Nahcivan", at: [45.1, 39.2] },
      { name: "Iran", at: [47, 38.3] },
    ],
  },
  {
    id: "guney",
    label: "Guney",
    color: GOLD,
    points: [
      { name: "Irak", at: [43.5, 34.6] },
      { name: "Suriye", at: [38, 35] },
    ],
  },
];

function isReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ring(points: ReadonlyArray<{ lat: number; lon: number }>): LngLat[] {
  return points.map((point) => [point.lon, point.lat]);
}

export function interpolateLine(start: LngLat, end: LngLat, steps = 80): LngLat[] {
  return Array.from({ length: steps + 1 }, (_, index) => [
    start[0] + ((end[0] - start[0]) * index) / steps,
    start[1] + ((end[1] - start[1]) * index) / steps,
  ]);
}

export function interpolateRoute(points: LngLat[], steps = 24): LngLat[] {
  return points
    .slice(0, -1)
    .flatMap((point, index) => interpolateLine(point, points[index + 1], steps).slice(0, -1))
    .concat(points[points.length - 1]);
}

function featureCollection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features };
}

function lineFeature(coordinates: LngLat[]): GeoJSON.Feature {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } };
}

function pointFeature(coordinates: LngLat, label?: string): GeoJSON.Feature {
  return { type: "Feature", properties: { label }, geometry: { type: "Point", coordinates } };
}

function polygonFeature(coordinates: LngLat[][]): GeoJSON.Feature {
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates } };
}

export class MotionController {
  private map: MapLibreMap;
  private prefix: string;
  private sourceIds: string[] = [];
  private layerIds: string[] = [];
  private raf = 0;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private cancelled = false;

  constructor(map: MapLibreMap, prefix: string) {
    this.map = map;
    this.prefix = prefix;
  }

  get isCancelled() {
    return this.cancelled;
  }

  cancel() {
    this.cancelled = true;
    cancelAnimationFrame(this.raf);
    this.timeouts.forEach(clearTimeout);
    this.timeouts = [];
    this.map.stop();
  }

  dispose() {
    this.cancel();
    const map = this.map;
    this.layerIds
      .slice()
      .reverse()
      .forEach((layerId) => {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
      });
    this.sourceIds
      .slice()
      .reverse()
      .forEach((sourceId) => {
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    this.layerIds = [];
    this.sourceIds = [];
  }

  wait(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(!this.cancelled), isReducedMotion() ? 0 : ms);
      this.timeouts.push(timer);
    });
  }

  flyTo(target: { center: LngLat; zoom: number }, duration: number): Promise<boolean> {
    if (this.cancelled) return Promise.resolve(false);
    const map = this.map;
    const reduced = isReducedMotion();
    return new Promise((resolve) => {
      map.once("moveend", () => resolve(!this.cancelled));
      map.flyTo({ center: target.center, zoom: target.zoom, duration: reduced ? 0 : duration });
    });
  }

  private ids(name: string) {
    const id = `motion-${this.prefix}-${name}`;
    return { sourceId: id, layerId: id };
  }

  private ensureSource(sourceId: string, data: GeoJSON.FeatureCollection) {
    const existing = this.map.getSource(sourceId) as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }
    this.map.addSource(sourceId, { type: "geojson", data });
    this.sourceIds.push(sourceId);
  }

  private addLayer(name: string, data: GeoJSON.FeatureCollection, layer: Omit<LayerSpecification, "id" | "source">) {
    const { sourceId, layerId } = this.ids(name);
    this.ensureSource(sourceId, data);
    if (!this.map.getLayer(layerId)) {
      this.map.addLayer({ ...layer, id: layerId, source: sourceId } as LayerSpecification);
      this.layerIds.push(layerId);
    }
  }

  private setData(name: string, data: GeoJSON.FeatureCollection) {
    const source = this.map.getSource(this.ids(name).sourceId) as GeoJSONSource | undefined;
    source?.setData(data);
  }

  addLabel(name: string, text: string, coordinates: LngLat, color = PAPER, size = 12) {
    this.addLayer(name, featureCollection([pointFeature(coordinates, text)]), {
      type: "symbol",
      layout: {
        "text-field": ["get", "label"],
        "text-size": size,
        "text-offset": [0, -1.15],
        "text-anchor": "center",
        "text-allow-overlap": true,
      },
      paint: {
        "text-color": color,
        "text-halo-color": GREEN_DARK,
        "text-halo-width": 1.4,
      },
    });
  }

  addFill(name: string, ringCoordinates: LngLat[], color: string, opacity: number) {
    this.addLayer(name, featureCollection([polygonFeature([ringCoordinates])]), {
      type: "fill",
      paint: { "fill-color": color, "fill-opacity": opacity },
    });
  }

  addCircle(name: string, coordinates: LngLat, color: string, radius: number) {
    this.addLayer(name, featureCollection([pointFeature(coordinates)]), {
      type: "circle",
      paint: {
        "circle-radius": radius,
        "circle-color": color,
        "circle-opacity": 0.85,
        "circle-stroke-color": PAPER,
        "circle-stroke-width": 1.5,
      },
    });
  }

  async animateLine(name: string, coordinates: LngLat[], color: string, width: number, duration: number): Promise<boolean> {
    this.addLayer(name, featureCollection([lineFeature([])]), {
      type: "line",
      paint: {
        "line-color": color,
        "line-width": width,
        "line-opacity": 0.94,
        "line-blur": 0.25,
      },
    });
    const start = performance.now();
    const reduced = isReducedMotion();
    return new Promise((resolve) => {
      const frame = (now: number) => {
        if (this.cancelled) return resolve(false);
        const t = reduced ? 1 : Math.min(1, (now - start) / duration);
        const count = Math.max(2, Math.ceil(t * (coordinates.length - 1)) + 1);
        this.setData(name, featureCollection([lineFeature(coordinates.slice(0, count))]));
        if (t < 1) this.raf = requestAnimationFrame(frame);
        else resolve(true);
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  async animateFill(name: string, update: (t: number) => LngLat[], color: string, opacity: number, duration: number): Promise<boolean> {
    this.addFill(name, update(0), color, opacity);
    const start = performance.now();
    const reduced = isReducedMotion();
    return new Promise((resolve) => {
      const frame = (now: number) => {
        if (this.cancelled) return resolve(false);
        const t = reduced ? 1 : Math.min(1, (now - start) / duration);
        this.setData(name, featureCollection([polygonFeature([update(t)])]));
        if (t < 1) this.raf = requestAnimationFrame(frame);
        else resolve(true);
      };
      this.raf = requestAnimationFrame(frame);
    });
  }
}

async function playWorld(motion: MotionController): Promise<void> {
  if (!(await motion.wait(350))) return;
  if (!(await motion.flyTo({ center: TURKEY, zoom: 4.25 }, 4700))) return;
  if (!(await motion.wait(250))) return;

  motion.addFill("turkey-fill-main", ring(TURKEY_BORDER_MAIN), LIME, 0.17);
  motion.addFill("turkey-fill-thrace", ring(TURKEY_BORDER_THRACE), LIME, 0.17);
  if (!(await motion.animateLine("turkey-outline-main", ring(TURKEY_BORDER_MAIN), LIME, 3, 1100))) return;
  if (!(await motion.animateLine("turkey-outline-thrace", ring(TURKEY_BORDER_THRACE), LIME, 3, 700))) return;
  motion.addCircle("turkey-point", TURKEY, LIME, 8);
  if (!(await motion.wait(260))) return;
  motion.addLabel("turkey-label", "TURKIYE", [35.15, 41.25], LIME, 13);
}

async function playMath(motion: MotionController): Promise<void> {
  const lines: [LngLat, LngLat, string, string][] = [
    [[26, 36], [45, 36], "36K", LIME],
    [[26, 42], [45, 42], "42K", LIME],
    [[26, 36], [26, 42], "26D", CORAL],
    [[45, 36], [45, 42], "45D", CORAL],
  ];

  for (let index = 0; index < lines.length; index++) {
    const [start, end, label, color] = lines[index];
    if (!(await motion.animateLine(`coord-${index}`, interpolateLine(start, end), color, 3.2, 1150))) return;
    if (!(await motion.wait(220))) return;
    motion.addLabel(`coord-label-${index}`, label, end, color, 13);
  }

  if (!(await motion.wait(250))) return;
  motion.addFill("coord-area", [[26, 36], [45, 36], [45, 42], [26, 42], [26, 36]], LIME, 0.14);
  await motion.animateLine("turkey-main", ring(TURKEY_BORDER_MAIN), PAPER, 2.6, 1200);
  if (motion.isCancelled) return;
  await motion.animateLine("turkey-thrace", ring(TURKEY_BORDER_THRACE), PAPER, 2.6, 850);
  if (motion.isCancelled) return;
  if (!(await motion.wait(320))) return;
  motion.addLabel("summary", "36K / 42K / 26D / 45D", [35.15, 39.4], LIME, 13);
}

async function playLatitude(motion: MotionController): Promise<void> {
  motion.addLabel("south", "Guney", [30.8, 36.6], GOLD, 13);
  motion.addLabel("north-ref", "Kuzey", [35.1, 42.15], PAPER, 13);
  if (!(await motion.wait(700))) return;
  const done = await motion.animateFill(
    "cooling-band",
    (t) => {
      const north = 36 + t * 6;
      return [[26, 36], [45, 36], [45, north], [26, north], [26, 36]];
    },
    SEA,
    0.16,
    1650,
  );
  if (!done) return;
  if (!(await motion.wait(300))) return;
  if (!(await motion.animateLine("north-flow", interpolateLine([35, 36.2], [35, 41.9]), CORAL, 3.4, 1450))) return;
  if (!(await motion.wait(320))) return;
  motion.addLabel("north", "Kuzeye gidildikce\nsicaklik genel olarak azalir", [35, 40.2], PAPER, 12);
  motion.addLabel("source", "36-42 Kuzey enlemleri", [35.1, 37.2], GOLD, 11);
}

async function playLongitude(motion: MotionController): Promise<void> {
  if (!(await motion.animateLine("west-meridian", interpolateLine([26, 36], [26, 42]), CORAL, 3.1, 1100))) return;
  motion.addLabel("west-label", "26D", [26, 42.2], CORAL, 13);
  if (!(await motion.wait(520))) return;
  if (!(await motion.animateLine("east-meridian", interpolateLine([45, 36], [45, 42]), GOLD, 3.1, 1100))) return;
  motion.addLabel("east-label", "45D", [45, 42.2], GOLD, 13);
  if (!(await motion.wait(420))) return;
  if (!(await motion.animateLine("connection", interpolateLine(WEST, EAST), LIME, 2.8, 1300))) return;
  motion.addLabel("degree", "19°", [35.2, 39.15], LIME, 14);
  if (!(await motion.wait(720))) return;
  motion.addLabel("times-four", "19 x 4", [35.2, 39.75], GOLD, 13);
  if (!(await motion.wait(720))) return;
  motion.addLabel("minutes", "76 dakika", [35.2, 40.3], PAPER, 14);
  motion.addLabel("direction", "Doguda yerel saat ileri", [35.2, 37.9], GOLD, 11);
}

async function playSpecial(motion: MotionController): Promise<void> {
  motion.addFill("turkey-fill-main", ring(TURKEY_BORDER_MAIN), LIME, 0.2);
  motion.addFill("turkey-fill-thrace", ring(TURKEY_BORDER_THRACE), LIME, 0.2);
  if (!(await motion.animateLine("turkey-outline-main", ring(TURKEY_BORDER_MAIN), LIME, 2.8, 900))) return;
  if (!(await motion.animateLine("turkey-outline-thrace", ring(TURKEY_BORDER_THRACE), LIME, 2.8, 650))) return;
  motion.addLabel("turkey-label", "Turkiye", [35.15, 41.15], LIME, 13);

  for (const [index, continent] of CONTINENTS.entries()) {
    if (!(await motion.wait(index === 0 ? 850 : 900))) return;
    if (!(await motion.animateLine(`special-link-${continent.id}`, interpolateLine(continent.at, TURKEY), CORAL, 2.3, 900))) return;
    motion.addCircle(`special-point-${continent.id}`, continent.at, CORAL, 7.5);
    motion.addLabel(`special-label-${continent.id}`, continent.label, [continent.at[0], continent.at[1] + 1.3], PAPER, 12);
  }

  if (!(await motion.wait(900))) return;
  motion.addLabel("special-summary", "Gecis konumu: Avrupa - Asya - Afrika", [33.4, 34.4], GOLD, 12);
}

async function playSeas(motion: MotionController): Promise<void> {
  if (!(await motion.animateLine("seas-turkey-main", ring(TURKEY_BORDER_MAIN), LIME, 2.6, 900))) return;
  if (!(await motion.animateLine("seas-turkey-thrace", ring(TURKEY_BORDER_THRACE), LIME, 2.6, 700))) return;
  motion.addLabel("seas-turkey", "Turkiye", [35.15, 40.75], LIME, 12);

  for (const [index, sea] of SEAS.entries()) {
    if (!(await motion.wait(index === 0 ? 550 : 680))) return;
    if (!(await motion.animateLine(`sea-link-${sea.id}`, interpolateLine(sea.at, sea.link), SEA, 2.8, 920))) return;
    motion.addCircle(`sea-point-${sea.id}`, sea.at, SEA, 8);
    motion.addLabel(`sea-label-${sea.id}`, sea.label, [sea.at[0], sea.at[1] + 0.9], SEA, 12);
  }
}

async function playStraits(motion: MotionController): Promise<void> {
  if (!(await motion.wait(400))) return;
  motion.addCircle("straits-black-sea", [31.5, 42.4], SEA, 8);
  motion.addLabel("straits-black-sea-label", "Karadeniz", [31.7, 42.8], SEA, 12);
  if (!(await motion.wait(820))) return;

  if (!(await motion.animateLine("to-istanbul", interpolateLine([31.5, 42.4], [29.03, 41.05]), SEA, 3.3, 980))) return;
  motion.addCircle("istanbul", [29.03, 41.05], CORAL, 8.5);
  motion.addLabel("istanbul-label", "Istanbul Bogazi", [29.03, 41.24], PAPER, 12);
  if (!(await motion.wait(760))) return;

  if (!(await motion.animateLine("to-marmara", interpolateLine([29.03, 41.05], [28.7, 40.7]), SEA, 3.3, 850))) return;
  motion.addCircle("marmara", [28.7, 40.7], SEA, 8);
  motion.addLabel("marmara-label", "Marmara Denizi", [28.7, 40.96], SEA, 12);
  if (!(await motion.wait(760))) return;

  if (!(await motion.animateLine("to-canakkale", interpolateLine([28.7, 40.7], [26.15, 40.15]), SEA, 3.3, 980))) return;
  motion.addCircle("canakkale", [26.15, 40.15], CORAL, 8.5);
  motion.addLabel("canakkale-label", "Canakkale Bogazi", [26.15, 40.38], PAPER, 12);
  if (!(await motion.wait(760))) return;

  if (!(await motion.animateLine("to-ege", interpolateLine([26.15, 40.15], [25.9, 39.6]), SEA, 3.2, 820))) return;
  motion.addCircle("ege", [25.9, 39.6], SEA, 7.5);
  motion.addLabel("ege-label", "Ege", [25.9, 39.92], SEA, 12);
  if (!(await motion.wait(700))) return;

  if (!(await motion.animateLine("to-akdeniz", interpolateRoute([[25.9, 39.6], [27.5, 38.2], [31.5, 35.7]], 30), SEA, 3.3, 1400))) return;
  motion.addCircle("akdeniz", [31.5, 35.7], SEA, 7.5);
  motion.addLabel("akdeniz-label", "Akdeniz", [31.5, 36.0], SEA, 12);
  if (!(await motion.wait(550))) return;
  motion.addLabel("flow", "Karadeniz -> Bogazlar -> Akdeniz", [28.6, 39.2], PAPER, 11);
}

async function playNeighbors(motion: MotionController): Promise<void> {
  if (!(await motion.animateLine("neighbors-turkey-main", ring(TURKEY_BORDER_MAIN), LIME, 2.6, 900))) return;
  if (!(await motion.animateLine("neighbors-turkey-thrace", ring(TURKEY_BORDER_THRACE), LIME, 2.6, 700))) return;
  motion.addLabel("neighbors-turkey-label", "Turkiye", [35.2, 40.85], LIME, 12);

  for (const [groupIndex, group] of NEIGHBOR_GROUPS.entries()) {
    if (!(await motion.wait(groupIndex === 0 ? 650 : 850))) return;
    motion.addLabel(`neighbor-group-${group.id}`, group.label, [35.1, 33.9 + groupIndex * 0.9], group.color, 12);
    for (const [pointIndex, point] of group.points.entries()) {
      const start: LngLat = [Math.min(Math.max(point.at[0], 26), 45), Math.min(Math.max(point.at[1], 36), 42)];
      if (!(await motion.animateLine(`neighbor-edge-${group.id}-${pointIndex}`, interpolateLine(start, point.at), group.color, 2.6, 720))) return;
      motion.addCircle(`neighbor-point-${group.id}-${pointIndex}`, point.at, group.color, 7.2);
      motion.addLabel(`neighbor-label-${group.id}-${pointIndex}`, point.name, [point.at[0], point.at[1] + 0.75], PAPER, 11);
      if (!(await motion.wait(260))) return;
    }
  }
}

export const animationPlayers: Record<string, (motion: MotionController) => Promise<void>> = {
  world: playWorld,
  math: playMath,
  latitude: playLatitude,
  longitude: playLongitude,
  special: playSpecial,
  seas: playSeas,
  straits: playStraits,
  neighbors: playNeighbors,
};
