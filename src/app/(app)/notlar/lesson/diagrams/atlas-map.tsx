"use client";

import { useEffect, useRef } from "react";
import { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

/**
 * Premium Lesson Standard v3.2 — gerçek harita motoru.
 *
 * SVG üzerine bindirilmiş sabit görsel yerine GERÇEK bir kartografik motor
 * (MapLibre GL JS) kullanılır: gerçek vektör harita stili (OpenFreeMap,
 * OSM verisiyle — ODbL), gerçek yükselti gölgelendirmesi (AWS Terrarium DEM
 * karoları, kamu malı), gerçek zoom/pan, ve öğretim katmanları (nokta,
 * çizgi, bölge) MapLibre'nin kendi GeoJSON kaynak/katman sistemiyle çizilir
 * — bu yüzden her zoom seviyesinde native/keskin görünür, "üzerine SVG
 * eklenmiş" hissi vermez.
 *
 * Kaynaklar:
 * - Temel harita: OpenFreeMap "Liberty" stili — openfreemap.org, OSM verisi
 *   (© OpenStreetMap katkıda bulunanlar, ODbL) — ücretsiz, anahtar gerekmez.
 * - Yükselti/hillshade: AWS Terrarium DEM karoları (Mapzen mirası, kamu
 *   malı) — s3.amazonaws.com/elevation-tiles-prod.
 *
 * `cooperativeGestures` açık: sayfa kaydırılırken harita fareyi "kilitlemez"
 * (Ctrl+tekerlek ile zoom) — gömülü ders haritası için doğru UX.
 */

export interface AtlasMarker {
  lng: number;
  lat: number;
  color: string;
  number?: number;
}

export interface AtlasLine {
  coordinates: ReadonlyArray<[number, number]>;
  color: string;
  width?: number;
  dashed?: boolean;
  curved?: boolean;
}

export interface AtlasRegion {
  coordinates: ReadonlyArray<[number, number]>;
  color: string;
  opacity?: number;
}

export interface AtlasCard {
  lng: number;
  lat: number;
  offset?: [number, number];
  number?: number;
  title: string;
  text?: string;
  color: string;
}

function curveCoordinates(coords: ReadonlyArray<[number, number]>, bend = 0.15): [number, number][] {
  if (coords.length !== 2) return coords as [number, number][];
  const [[x1, y1], [x2, y2]] = coords;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const cx = mx - dy * bend;
  const cy = my + dx * bend;
  const steps = 24;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const xA = x1 + (cx - x1) * t;
    const yA = y1 + (cy - y1) * t;
    const xB = cx + (x2 - cx) * t;
    const yB = cy + (y2 - cy) * t;
    pts.push([xA + (xB - xA) * t, yA + (yB - yA) * t]);
  }
  return pts;
}

export function AtlasMap({
  center,
  zoom,
  bounds,
  height = 420,
  markers = [],
  lines = [],
  regions = [],
  cards = [],
  hillshade = true,
  interactive = true,
}: {
  center?: [number, number];
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  height?: number;
  markers?: ReadonlyArray<AtlasMarker>;
  lines?: ReadonlyArray<AtlasLine>;
  regions?: ReadonlyArray<AtlasRegion>;
  cards?: ReadonlyArray<AtlasCard>;
  hillshade?: boolean;
  interactive?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // React 18 Strict Mode geliştirme modunda bu efekti mount→cleanup→mount
    // sırasıyla iki kez çalıştırır. `cancelled` bayrağı, ilk (hemen iptal
    // edilen) çalıştırmadan kalan asenkron `"load"` olayının artık var
    // olmayan haritaya katman eklemeye çalışmasını engeller.
    let cancelled = false;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: center ?? [35, 39],
      zoom: zoom ?? 5.2,
      attributionControl: false,
      interactive,
      cooperativeGestures: interactive,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
    });

    const markerInstances: MapLibreMarker[] = [];

    map.on("load", () => {
      if (cancelled) return;
      if (hillshade) {
        map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 15,
        });
        map.addLayer({
          id: "atlas-hillshade",
          type: "hillshade",
          source: "terrain-dem",
          paint: { "hillshade-exaggeration": 0.55, "hillshade-illumination-direction": 315 },
        });
      }

      regions.forEach((region, i) => {
        const id = `atlas-region-${i}`;
        map.addSource(id, {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [region.coordinates as [number, number][]] } },
        });
        map.addLayer({ id, type: "fill", source: id, paint: { "fill-color": region.color, "fill-opacity": region.opacity ?? 0.22 } });
        map.addLayer({ id: `${id}-outline`, type: "line", source: id, paint: { "line-color": region.color, "line-width": 1.5, "line-opacity": 0.6 } });
      });

      lines.forEach((line, i) => {
        const id = `atlas-line-${i}`;
        const coords = line.curved ? curveCoordinates(line.coordinates) : (line.coordinates as [number, number][]);
        map.addSource(id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } } });
        map.addLayer({
          id,
          type: "line",
          source: id,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": line.color,
            "line-width": line.width ?? 3.5,
            ...(line.dashed ? { "line-dasharray": [2, 1.5] } : {}),
          },
        });
        const last = coords[coords.length - 1];
        const prev = coords[coords.length - 2] ?? coords[0];
        const bearing = (Math.atan2(last[0] - prev[0], last[1] - prev[1]) * 180) / Math.PI;
        const arrowEl = document.createElement("div");
        arrowEl.style.width = "0";
        arrowEl.style.height = "0";
        arrowEl.style.borderLeft = "6px solid transparent";
        arrowEl.style.borderRight = "6px solid transparent";
        arrowEl.style.borderBottom = `10px solid ${line.color}`;
        arrowEl.style.transform = `rotate(${bearing}deg)`;
        markerInstances.push(new MapLibreMarker({ element: arrowEl, anchor: "center" }).setLngLat(last).addTo(map));
      });

      markers.forEach((m) => {
        const el = document.createElement("div");
        el.style.width = "26px";
        el.style.height = "26px";
        el.style.borderRadius = "50%";
        el.style.background = m.color;
        el.style.border = "2.5px solid var(--background)";
        el.style.boxShadow = "0 2px 6px rgb(0 0 0 / 0.4)";
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.justifyContent = "center";
        el.style.color = "var(--background)";
        el.style.fontSize = "12px";
        el.style.fontWeight = "700";
        el.style.fontFamily = "inherit";
        if (m.number !== undefined) el.textContent = String(m.number);
        markerInstances.push(new MapLibreMarker({ element: el, anchor: "center" }).setLngLat([m.lng, m.lat]).addTo(map));
      });

      cards.forEach((c) => {
        const el = document.createElement("div");
        el.className = "flex flex-col gap-1 rounded-2xl border border-border bg-card p-3 shadow-[0_6px_20px_rgb(0,0,0,0.28)]";
        el.style.width = "216px";
        el.style.borderLeft = `3px solid ${c.color}`;
        const head = document.createElement("div");
        head.className = "flex items-center gap-2.5";
        if (c.number !== undefined) {
          const badge = document.createElement("span");
          badge.className = "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold";
          badge.style.backgroundColor = c.color;
          badge.style.color = "var(--background)";
          badge.textContent = String(c.number);
          head.appendChild(badge);
        }
        const titleEl = document.createElement("span");
        titleEl.className = "text-[16px] leading-tight font-semibold";
        titleEl.style.color = c.color;
        titleEl.textContent = c.title;
        head.appendChild(titleEl);
        el.appendChild(head);
        if (c.text) {
          const textEl = document.createElement("p");
          textEl.className = "text-[14px] leading-snug text-muted-foreground";
          textEl.textContent = c.text;
          el.appendChild(textEl);
        }
        markerInstances.push(
          new MapLibreMarker({ element: el, anchor: "left", offset: c.offset ?? [16, 0] }).setLngLat([c.lng, c.lat]).addTo(map),
        );
      });

      if (bounds) {
        map.fitBounds(bounds, { padding: 50, duration: 0 });
      }
    });

    return () => {
      cancelled = true;
      markerInstances.forEach((m) => m.remove());
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative w-full overflow-hidden" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" />
      <a
        href="https://openfreemap.org"
        target="_blank"
        rel="noreferrer"
        className="absolute bottom-1 right-1 inline-flex min-h-6 items-center rounded bg-card px-2 py-0.5 text-[9px] text-muted-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        © OpenStreetMap katkıda bulunanlar · OpenFreeMap
      </a>
    </div>
  );
}
