import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from "maplibre-gl";
import { TURKEY_BORDER_MAIN, TURKEY_BORDER_THRACE } from "@/app/(app)/notlar/lesson/diagrams/atlas/turkey-border";
import type { LessonMapConfig, MapPoint } from "./types";

type LngLat = [number, number];

const LIME = "#d7ff6d";
const CORAL = "#eb7657";
const PAPER = "#f6f4ed";
const SEA = "#74ddf2";
const GOLD = "#ffcf83";
const GREEN_DARK = "#10231f";

const TURKEY: LngLat = [35.15, 39];

const SEAS: MapPoint[] = [
  { id: "karadeniz", name: "Karadeniz", coordinates: [34.5, 42.2] },
  { id: "ege", name: "Ege Denizi", coordinates: [25.8, 38.5] },
  { id: "akdeniz", name: "Akdeniz", coordinates: [34, 35.6] },
  { id: "marmara", name: "Marmara Denizi", coordinates: [28, 40.7] },
];

const NEIGHBORS: MapPoint[] = [
  { id: "yunanistan", name: "Yunanistan", coordinates: [23, 39] },
  { id: "bulgaristan", name: "Bulgaristan", coordinates: [25.4, 42.5] },
  { id: "gurcistan", name: "Gurcistan", coordinates: [42.2, 42] },
  { id: "ermenistan", name: "Ermenistan", coordinates: [44.7, 40.2] },
  { id: "nahcivan", name: "Nahcivan (Azerbaycan)", coordinates: [45.1, 39.2] },
  { id: "iran", name: "Iran", coordinates: [47, 38.3] },
  { id: "irak", name: "Irak", coordinates: [43.5, 34.6] },
  { id: "suriye", name: "Suriye", coordinates: [38, 35] },
];

const STRAIT_POINTS: MapPoint[] = [
  { id: "istanbul-bogazi", name: "Istanbul Bogazi", coordinates: [29.03, 41.05] },
  { id: "canakkale-bogazi", name: "Canakkale Bogazi", coordinates: [26.15, 40.15] },
];

const CONTINENTS: MapPoint[] = [
  { id: "avrupa", name: "Avrupa", coordinates: [13, 49] },
  { id: "asya", name: "Asya", coordinates: [59, 38] },
  { id: "afrika", name: "Afrika", coordinates: [19, 18] },
];

function ring(points: ReadonlyArray<{ lat: number; lon: number }>): LngLat[] {
  return points.map((point) => [point.lon, point.lat]);
}

function lineFeature(id: string, coordinates: LngLat[], label?: string): GeoJSON.Feature {
  return { type: "Feature", properties: { id, label }, geometry: { type: "LineString", coordinates } };
}

function pointFeature(point: MapPoint, extra?: Record<string, string | number>): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: { id: point.id, label: point.name, ...extra },
    geometry: { type: "Point", coordinates: point.coordinates },
  };
}

function polygonFeature(id: string, coordinates: LngLat[][]): GeoJSON.Feature {
  return { type: "Feature", properties: { id }, geometry: { type: "Polygon", coordinates } };
}

function featureCollection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features };
}

function ensureSource(map: MapLibreMap, sourceId: string, data: GeoJSON.FeatureCollection) {
  const existing = map.getSource(sourceId) as GeoJSONSource | undefined;
  if (existing) {
    existing.setData(data);
    return;
  }
  map.addSource(sourceId, { type: "geojson", data });
}

function ensureLayer(map: MapLibreMap, layer: LayerSpecification) {
  if (!map.getLayer(layer.id)) map.addLayer(layer);
}

function addFill(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection, color: string, opacity: number) {
  ensureSource(map, id, data);
  ensureLayer(map, {
    id,
    type: "fill",
    source: id,
    paint: { "fill-color": color, "fill-opacity": opacity },
  } as LayerSpecification);
}

function addLine(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection, color: string, width: number, opacity = 0.9) {
  ensureSource(map, id, data);
  ensureLayer(map, {
    id: `${id}-casing`,
    type: "line",
    source: id,
    paint: {
      "line-color": GREEN_DARK,
      "line-width": width + 3,
      "line-opacity": Math.min(opacity + 0.08, 1),
      "line-blur": 0.3,
    },
  } as LayerSpecification);
  ensureLayer(map, {
    id,
    type: "line",
    source: id,
    paint: {
      "line-color": color,
      "line-width": width,
      "line-opacity": opacity,
      "line-blur": 0.2,
    },
  } as LayerSpecification);
}

function addCircle(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection, color: string) {
  ensureSource(map, id, data);
  ensureLayer(map, {
    id,
    type: "circle",
    source: id,
    paint: {
      "circle-radius": ["coalesce", ["get", "radius"], 7],
      "circle-color": color,
      "circle-opacity": 0.9,
      "circle-stroke-color": PAPER,
      "circle-stroke-width": 2.8,
    },
  } as LayerSpecification);
}

function addLabels(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection, color = PAPER) {
  ensureSource(map, id, data);
  ensureLayer(map, {
    id,
    type: "symbol",
    source: id,
    layout: {
      "text-field": ["get", "label"],
      "text-size": ["coalesce", ["get", "size"], 13],
      "text-offset": [0, -1.3],
      "text-anchor": "center",
      "text-allow-overlap": true,
    },
    paint: {
      "text-color": color,
      "text-halo-color": GREEN_DARK,
      "text-halo-width": 1.4,
    },
  } as LayerSpecification);
}

function turkeyData() {
  return featureCollection([
    polygonFeature("turkey-main", [ring(TURKEY_BORDER_MAIN)]),
    polygonFeature("turkey-thrace", [ring(TURKEY_BORDER_THRACE)]),
  ]);
}

function addTurkeyHighlight(map: MapLibreMap, prefix: string, fillOpacity = 0.14) {
  const data = turkeyData();
  addFill(map, `${prefix}-turkey-fill`, data, LIME, fillOpacity);
  addLine(map, `${prefix}-turkey-line`, data, LIME, 3.2, 0.98);
}

function addCoordinateFrame(map: MapLibreMap, prefix: string) {
  const rectangle: LngLat[] = [[26, 36], [45, 36], [45, 42], [26, 42], [26, 36]];
  addFill(map, `${prefix}-coord-fill`, featureCollection([polygonFeature("coord-range", [rectangle])]), LIME, 0.09);
  addLine(
    map,
    `${prefix}-coord-lines`,
    featureCollection([
      lineFeature("36k", [[26, 36], [45, 36]], "36K"),
      lineFeature("42k", [[26, 42], [45, 42]], "42K"),
      lineFeature("26d", [[26, 36], [26, 42]], "26D"),
      lineFeature("45d", [[45, 36], [45, 42]], "45D"),
    ]),
    LIME,
    3.2,
    0.95,
  );
  addLabels(
    map,
    `${prefix}-coord-labels`,
    featureCollection([
      pointFeature({ id: "36k", name: "36K", coordinates: [45.1, 36] }, { size: 13 }),
      pointFeature({ id: "42k", name: "42K", coordinates: [45.1, 42] }, { size: 13 }),
      pointFeature({ id: "26d", name: "26D", coordinates: [26, 42.25] }, { size: 13 }),
      pointFeature({ id: "45d", name: "45D", coordinates: [45, 42.25] }, { size: 13 }),
    ]),
    LIME,
  );
}

function setupMath(map: MapLibreMap, prefix: string) {
  addCoordinateFrame(map, prefix);
  addTurkeyHighlight(map, prefix);
}

function setupLatitude(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.08);
  addFill(
    map,
    `${prefix}-latitude-bands`,
    featureCollection([
      polygonFeature("south", [[[26, 36], [45, 36], [45, 38], [26, 38], [26, 36]]]),
      polygonFeature("middle", [[[26, 38], [45, 38], [45, 40], [26, 40], [26, 38]]]),
      polygonFeature("north", [[[26, 40], [45, 40], [45, 42], [26, 42], [26, 40]]]),
    ]),
    GOLD,
    0.12,
  );
  addLine(map, `${prefix}-north-arrow`, featureCollection([lineFeature("north", [[35, 36.2], [35, 41.8]], "kuzeye")]), CORAL, 3, 0.9);
  addLabels(
    map,
    `${prefix}-latitude-labels`,
    featureCollection([
      pointFeature({ id: "south", name: "daha sicak", coordinates: [31, 36.6] }, { size: 11 }),
      pointFeature({ id: "north", name: "genel olarak daha serin", coordinates: [35, 42.1] }, { size: 11 }),
    ]),
  );
}

function setupLongitude(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.08);
  addLine(
    map,
    `${prefix}-longitude-meridians`,
    featureCollection([
      lineFeature("26d", [[26, 36], [26, 42]], "26D"),
      lineFeature("45d", [[45, 36], [45, 42]], "45D"),
    ]),
    CORAL,
    2.4,
    0.9,
  );
  addFill(map, `${prefix}-longitude-fill`, featureCollection([polygonFeature("east-west", [[[26, 36], [45, 36], [45, 42], [26, 42], [26, 36]]])]), GOLD, 0.1);
  addLine(map, `${prefix}-time-flow`, featureCollection([lineFeature("time", [[26.5, 39], [44.5, 39]], "76 dakika")]), GOLD, 3, 0.85);
  addLabels(
    map,
    `${prefix}-longitude-labels`,
    featureCollection([
      pointFeature({ id: "west", name: "bati", coordinates: [26, 42.25] }, { size: 11 }),
      pointFeature({ id: "east", name: "doguda sabah once baslar", coordinates: [45, 42.25] }, { size: 11 }),
    ]),
    GOLD,
  );
}

function setupSpecial(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.18);
  addLine(
    map,
    `${prefix}-continent-links`,
    featureCollection(CONTINENTS.map((point) => lineFeature(point.id, [point.coordinates, TURKEY], point.name))),
    LIME,
    1.8,
    0.7,
  );
  addCircle(map, `${prefix}-continents`, featureCollection(CONTINENTS.map((point) => pointFeature(point, { radius: 8 }))), CORAL);
  addLabels(map, `${prefix}-continent-labels`, featureCollection(CONTINENTS.map((point) => pointFeature(point, { size: 12 }))), PAPER);
}

function setupSeas(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.06);
  addCircle(map, `${prefix}-sea-points`, featureCollection(SEAS.map((point) => pointFeature(point, { radius: 7 }))), SEA);
  addLabels(map, `${prefix}-sea-labels`, featureCollection(SEAS.map((point) => pointFeature(point, { size: 11 }))), SEA);
  addLine(
    map,
    `${prefix}-sea-contact`,
    featureCollection([
      lineFeature("black-sea", [[34.5, 42.2], [35.5, 41.2]]),
      lineFeature("aegean", [[25.8, 38.5], [27.1, 38.9]]),
      lineFeature("mediterranean", [[34, 35.6], [34.1, 36.4]]),
    ]),
    SEA,
    2.6,
    0.78,
  );
}

function setupStraits(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.05);
  const route: LngLat[] = [[31.5, 42.4], [29.05, 41.08], [28.7, 40.7], [26.15, 40.15], [25.9, 39.6], [27.5, 38.2], [31.5, 35.7]];
  addLine(map, `${prefix}-strait-route`, featureCollection([lineFeature("strait-route", route)]), SEA, 3.2, 0.85);
  addCircle(map, `${prefix}-strait-points`, featureCollection(STRAIT_POINTS.map((point) => pointFeature(point, { radius: 7 }))), CORAL);
  addLabels(map, `${prefix}-strait-labels`, featureCollection(STRAIT_POINTS.map((point) => pointFeature(point, { size: 11 }))), PAPER);
}

function setupNeighbors(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.06);
  addLine(
    map,
    `${prefix}-neighbor-edges`,
    featureCollection([
      lineFeature("yunanistan", [[26.0, 40.7], [26.4, 41.7]]),
      lineFeature("bulgaristan", [[26.4, 41.7], [29.0, 41.2]]),
      lineFeature("gurcistan", [[41.4, 41.4], [43.4, 41.2]]),
      lineFeature("ermenistan", [[43.7, 40.9], [44.8, 39.7]]),
      lineFeature("nahcivan", [[44.7, 39.3], [45.3, 39.1]]),
      lineFeature("iran", [[44.3, 39.6], [44.8, 37.0]]),
      lineFeature("irak", [[42.0, 37.3], [44.5, 37.0]]),
      lineFeature("suriye", [[36.8, 36.8], [40.8, 37.1]]),
    ]),
    CORAL,
    2.6,
    0.86,
  );
  addCircle(map, `${prefix}-neighbor-points`, featureCollection(NEIGHBORS.map((point) => pointFeature(point, { radius: 6 }))), CORAL);
  addLabels(map, `${prefix}-neighbor-labels`, featureCollection(NEIGHBORS.map((point) => pointFeature(point, { size: 10 }))), PAPER);
}

function setupFinalTask(map: MapLibreMap, prefix: string) {
  addTurkeyHighlight(map, prefix, 0.06);
  addCoordinateFrame(map, prefix);
  setupSeas(map, `${prefix}-seas`);
  setupStraits(map, `${prefix}-straits`);
  const targets = [...SEAS, ...STRAIT_POINTS, NEIGHBORS[0], NEIGHBORS[1], NEIGHBORS[4]];
  addCircle(
    map,
    `${prefix}-task-targets`,
    featureCollection(targets.map((point) => pointFeature(point, { radius: 9 }))),
    LIME,
  );
  addLabels(map, `${prefix}-task-labels`, featureCollection(targets.map((point) => pointFeature(point, { size: 12 }))), LIME);
}

export function setupSceneLayers(map: MapLibreMap, config: LessonMapConfig) {
  const prefix = `scene-${config.id}`;
  if (config.scene === "math") setupMath(map, prefix);
  if (config.scene === "latitude") setupLatitude(map, prefix);
  if (config.scene === "longitude") setupLongitude(map, prefix);
  if (config.scene === "special") setupSpecial(map, prefix);
  if (config.scene === "seas") setupSeas(map, prefix);
  if (config.scene === "straits") setupStraits(map, prefix);
  if (config.scene === "neighbors") setupNeighbors(map, prefix);
  if (config.scene === "final-task") setupFinalTask(map, prefix);
}
