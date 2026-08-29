"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "../cog01.module.css";
import { createProjector } from "@/app/(app)/notlar/lesson/diagrams/atlas/projection";
import { SCENES, sceneDuration, type GeoWindow, type Mark, type SceneSpec } from "../_lib/atlas-scenes";
import type { MapSceneKind } from "../_lib/types";

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface AtlasMapProps {
  scene: MapSceneKind;
  /** Sahne başına benzersiz — aynı sayfada birden çok harita olduğunda id çakışmasını önler. */
  mapId: string;
  className?: string;
  /** Öğrencinin haritaya tıklamasıyla coğrafi nokta döndürür (final görev). */
  onPick?: (lon: number, lat: number) => void;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Coğrafi pencereyi base map'in piksel uzayındaki viewBox'a çevirir. */
function toViewBox(spec: SceneSpec, win: GeoWindow): ViewBox {
  const project = createProjector(spec.baseMap.bounds, spec.baseMap.pixelSize);
  const topLeft = project(win.latMax, win.lonMin);
  const bottomRight = project(win.latMin, win.lonMax);
  return {
    x: topLeft.x,
    y: topLeft.y,
    w: bottomRight.x - topLeft.x,
    h: bottomRight.y - topLeft.y,
  };
}

interface CameraSegment {
  t0: number;
  t1: number;
  from: GeoWindow;
  to: GeoWindow;
}

/** Adımlardaki `view` hedeflerinden kamera zaman çizelgesi üretir. */
function buildCamera(spec: SceneSpec): CameraSegment[] {
  const segments: CameraSegment[] = [];
  let current = spec.view;
  let t = 0;
  for (const step of spec.steps) {
    if (step.view) {
      segments.push({ t0: t, t1: t + step.d, from: current, to: step.view });
      current = step.view;
    }
    t += step.d;
  }
  return segments;
}

function cameraAt(spec: SceneSpec, segments: CameraSegment[], elapsed: number): GeoWindow {
  let win = spec.view;
  for (const segment of segments) {
    if (elapsed >= segment.t1) {
      win = segment.to;
    } else if (elapsed > segment.t0) {
      const p = easeInOut((elapsed - segment.t0) / (segment.t1 - segment.t0));
      return {
        lonMin: lerp(segment.from.lonMin, segment.to.lonMin, p),
        lonMax: lerp(segment.from.lonMax, segment.to.lonMax, p),
        latMin: lerp(segment.from.latMin, segment.to.latMin, p),
        latMax: lerp(segment.from.latMax, segment.to.latMax, p),
      };
    }
  }
  return win;
}

interface ActiveMark {
  mark: Mark;
  /** 0..1 — çizim/belirme ilerlemesi. */
  p: number;
}

/** Geçen süreye göre hangi işaretlerin hangi ilerlemeyle görüneceğini hesaplar. */
function marksAt(spec: SceneSpec, elapsed: number): ActiveMark[] {
  const active: ActiveMark[] = [];
  let t = 0;
  for (const step of spec.steps) {
    const t0 = t;
    const t1 = t + step.d;
    t = t1;
    if (!step.marks || elapsed <= t0) continue;
    const p = elapsed >= t1 ? 1 : (elapsed - t0) / (t1 - t0);
    for (const mark of step.marks) active.push({ mark, p });
  }
  return active;
}

export function AtlasMap({ scene, mapId, className, onPick }: AtlasMapProps) {
  const spec = SCENES[scene];
  const frameRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const rafRef = useRef(0);
  const startRef = useRef(0);

  const [size, setSize] = useState({ width: 520, height: 410 });
  const [imageReady, setImageReady] = useState(false);
  const [inView, setInView] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [runId, setRunId] = useState(0);

  const total = useMemo(() => sceneDuration(spec), [spec]);
  const camera = useMemo(() => buildCamera(spec), [spec]);
  const project = useMemo(
    () => createProjector(spec.baseMap.bounds, spec.baseMap.pixelSize),
    [spec],
  );

  /* Gerçek hazırlık: base map görseli gerçekten yüklenene kadar skeleton kalkmaz. */
  useEffect(() => {
    let cancelled = false;
    setImageReady(false);
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setImageReady(true);
    };
    img.onerror = () => {
      if (!cancelled) console.warn(`Base map yuklenemedi: ${spec.baseMap.assetPath}`);
    };
    img.src = spec.baseMap.assetPath;
    return () => {
      cancelled = true;
    };
  }, [spec.baseMap.assetPath]);

  /* Ölçüm — ekran pikseli sabit kalsın diye viewBox↔px ölçeği buradan gelir. */
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* Animasyon yalnızca görünür olunca başlar. */
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* rAF zaman çizelgesi sürücüsü — tek döngü, tek cleanup. */
  useEffect(() => {
    if (!imageReady || !inView) return;

    if (prefersReducedMotion()) {
      setElapsed(total);
      return;
    }

    startRef.current = performance.now();
    setElapsed(0);

    const tick = (now: number) => {
      const value = now - startRef.current;
      setElapsed(Math.min(value, total));
      if (value < total) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [imageReady, inView, total, runId]);

  const replay = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    setElapsed(0);
    setRunId((value) => value + 1);
  }, []);

  const view = cameraAt(spec, camera, elapsed);
  const box = toViewBox(spec, view);

  /* viewBox birimi / ekran pikseli — kalem kalınlığı ve yazı boyutu sabit kalsın. */
  const scale = Math.min(size.width / box.w, size.height / box.h);
  const k = scale > 0 ? 1 / scale : 1;

  const toXY = (lon: number, lat: number) => project(lat, lon);

  const handleClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (!onPick) return;
      const svg = svgRef.current;
      const ctm = svg?.getScreenCTM();
      if (!svg || !ctm) return;
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const local = point.matrixTransform(ctm.inverse());
      const { bounds, pixelSize } = spec.baseMap;
      const lon = bounds.lonMin + (local.x / pixelSize.width) * (bounds.lonMax - bounds.lonMin);
      const lat = bounds.latMax - (local.y / pixelSize.height) * (bounds.latMax - bounds.latMin);
      onPick(lon, lat);
    },
    [onPick, spec.baseMap],
  );

  const active = marksAt(spec, elapsed);
  const hasAnimation = spec.steps.some((step) => step.marks && step.marks.length > 0) && total > 1200;

  return (
    <div ref={frameRef} className={[styles.mapFrame, className].filter(Boolean).join(" ")} data-map-frame={mapId}>
      <svg
        ref={svgRef}
        className={styles.atlasSvg}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={spec.baseMap.label}
        onClick={onPick ? handleClick : undefined}
        style={onPick ? { cursor: "crosshair" } : undefined}
      >
        <image
          href={spec.baseMap.assetPath}
          x={0}
          y={0}
          width={spec.baseMap.pixelSize.width}
          height={spec.baseMap.pixelSize.height}
        />
        {active.map(({ mark, p }) => renderMark(mark, p, k, toXY))}
      </svg>

      {!imageReady && (
        <div className={styles.mapSkeleton} aria-hidden="true">
          <div className={styles.mapSkeletonPulse} />
        </div>
      )}

      <span className={styles.mapAttribution}>{spec.baseMap.attribution}</span>

      {hasAnimation && imageReady && (
        <button type="button" className={styles.replayButton} onClick={replay}>
          Animasyonu tekrar oynat
        </button>
      )}
    </div>
  );
}

type ToXY = (lon: number, lat: number) => { x: number; y: number };

function pointsToPath(points: Array<[number, number]>, toXY: ToXY, close: boolean): string {
  const d = points
    .map((point, index) => {
      const { x, y } = toXY(point[0], point[1]);
      return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
  return close ? `${d} Z` : d;
}

/** Çizim ilerlemesi: pathLength=1 normalize edilir, dashoffset ile soldan sağa açılır. */
function drawProps(p: number, k: number, dashed?: boolean) {
  if (p >= 1) {
    return dashed ? { strokeDasharray: `${6 * k} ${5 * k}` } : {};
  }
  return { pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - p };
}

function renderMark(mark: Mark, p: number, k: number, toXY: ToXY) {
  const halo = { stroke: "#10231f", strokeWidth: 3.2 * k };

  if (mark.t === "line") {
    const a = toXY(mark.from[0], mark.from[1]);
    const b = toXY(mark.to[0], mark.to[1]);
    const d = `M${a.x.toFixed(2)} ${a.y.toFixed(2)} L${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
    return (
      <g key={mark.id}>
        <path d={d} fill="none" strokeLinecap="round" {...halo} {...drawProps(p, k)} opacity={0.55} />
        <path
          d={d}
          fill="none"
          stroke={mark.color}
          strokeWidth={(mark.width ?? 2.2) * k}
          strokeLinecap="round"
          {...drawProps(p, k, mark.dashed)}
        />
      </g>
    );
  }

  if (mark.t === "path") {
    const d = pointsToPath(mark.pts, toXY, false);
    return (
      <g key={mark.id}>
        <path d={d} fill="none" strokeLinecap="round" strokeLinejoin="round" {...halo} {...drawProps(p, k)} opacity={0.55} />
        <path
          d={d}
          fill="none"
          stroke={mark.color}
          strokeWidth={(mark.width ?? 2.2) * k}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...drawProps(p, k, mark.dashed)}
        />
      </g>
    );
  }

  if (mark.t === "poly") {
    const d = pointsToPath(mark.pts, toXY, true);
    return (
      <g key={mark.id}>
        {mark.fill && <path d={d} fill={mark.fill} stroke="none" opacity={(mark.opacity ?? 0.15) * p} />}
        {mark.stroke && (
          <path
            d={d}
            fill="none"
            stroke={mark.stroke}
            strokeWidth={(mark.width ?? 2) * k}
            strokeLinejoin="round"
            {...drawProps(p, k)}
          />
        )}
      </g>
    );
  }

  if (mark.t === "dot") {
    const c = toXY(mark.at[0], mark.at[1]);
    return (
      <circle
        key={mark.id}
        cx={c.x}
        cy={c.y}
        r={(mark.r ?? 5) * k * Math.min(1, 0.4 + p)}
        fill={mark.color}
        stroke="#10231f"
        strokeWidth={1.6 * k}
        opacity={p}
      />
    );
  }

  const c = toXY(mark.at[0], mark.at[1]);
  return (
    <text
      key={mark.id}
      x={c.x}
      y={c.y + (mark.dy ?? -10) * k}
      fill={mark.color}
      fontSize={(mark.size ?? 12) * k}
      textAnchor="middle"
      opacity={p}
      stroke="#10231f"
      strokeWidth={3 * k}
      style={{ paintOrder: "stroke", fontWeight: 700, letterSpacing: 0 }}
      className={styles.atlasLabel}
    >
      {mark.text}
    </text>
  );
}
