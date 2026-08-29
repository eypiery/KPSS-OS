"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import styles from "../cog01.module.css";
import {
  TEACHING_SCENES,
  sceneDuration,
  type LngLat,
  type Mark,
  type TeachingScene,
} from "../_lib/teaching-scenes";
import type { MapSceneKind } from "../_lib/types";

interface MapTeachingOverlayProps {
  map: MapLibreMap | null;
  scene: MapSceneKind;
  /**
   * Harita hem viewport'ta hem de gerçekten boyanmış durumda.
   * Bu bayrak animasyonun TETİKLEYİCİSİDİR, sürücüsü değil: bir kez true
   * olduğunda zaman çizelgesi başlar ve `active` sonradan false olsa bile
   * (kullanıcı scroll'la uzaklaşsa bile) sonuna kadar akmaya devam eder.
   */
  active: boolean;
  /** Değiştiğinde animasyon baştan oynar (replay). */
  runId: number;
  /** Kullanıcı hareketi açıkça talep etti (replay) — reduced-motion kısıtı uygulanmaz. */
  userInitiated?: boolean;
  /**
   * Harita yaklaşma bandında mı?
   *
   * PERFORMANS: kamera hareketinde işaretleri yeniden projelemek için MapLibre
   * olaylarına abone olunur. Ekrandan çok uzaktaki haritalar için bu abonelik
   * tamamen gereksizdir — görünmeyen bir sahnenin yeniden projelenmesi
   * kimsenin görmediği bir React render'ı demektir. Bayrak false iken hiçbir
   * dinleyici kurulmaz. Zaman çizelgesi bundan ETKİLENMEZ: oynayan bir sekans
   * zaten her karede kendi yeniden çizimini tetikliyor.
   */
  projecting?: boolean;
}

/**
 * `prefers-reduced-motion` yorumu.
 *
 * ÖLÇÜLMÜŞ GERÇEK: bu üretim makinesinde bu tercih AÇIK. Eski davranış
 * (animasyonu anında son karesine atlatmak) öğretim sekansını tamamen
 * görünmez kılıyordu — harita çalışsa bile öğrenci hiçbir adımı göremiyordu.
 *
 * Yeni yorum, erişilebilirlik kılavuzlarına uygun ve öğretimi korur:
 *   • BÜYÜK hareket (uzun kamera uçuşu/zoom) → süresi kısaltılır
 *     (REDUCED_CAMERA_MS), böylece uzun süpürme hareketi ortadan kalkar ama
 *     "nereden nereye geldik" bilgisi kaybolmaz.
 *   • ÇİZGİ ÇİZİMİ → kısıtlanmaz. Bir öğretim çizgisinin ucundan ucuna
 *     ilerlemesi, ekranın küçük bir bölümünde geçen kontrollü bir ilerleme
 *     göstergesidir; vestibüler rahatsızlık yaratan sınıfa girmez. Daha önce
 *     burada opaklık geçişine düşülüyordu ve çizgiler "pat diye" beliriyordu.
 */
const REDUCED_CAMERA_MS = 900;

/** Yumuşak yavaşlayan eğri — robotik lineer ilerlemeyi engeller. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

function readReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Globe projeksiyonunda kürenin arka yüzündeki noktalar da bir ekran
 * koordinatına projelenir — oraya etiket çizersek yanlış yerde görünür.
 * project→unproject gidiş-dönüşü, arka yüzde belirgin şekilde sapar.
 */
function onVisibleSide(map: MapLibreMap, at: LngLat): boolean {
  const point = map.project(at);
  const back = map.unproject(point);
  const rawLng = back.lng - at[0];
  const deltaLng = Math.abs(((rawLng + 180) % 360 + 360) % 360 - 180);
  return deltaLng < 1 && Math.abs(back.lat - at[1]) < 1;
}

export function MapTeachingOverlay({
  map,
  scene,
  active,
  runId,
  userInitiated = false,
  projecting = true,
}: MapTeachingOverlayProps) {
  const spec: TeachingScene = TEACHING_SCENES[scene];
  const total = useMemo(() => sceneDuration(spec), [spec]);

  const [, forceRender] = useReducer((value: number) => value + 1, 0);
  /**
   * Harita instance'ı ref'te tutulur: havuz baskısıyla yeniden kurulduğunda
   * kimliği değişiyor ve zaman çizelgesi efekti bunu bağımlılık olarak
   * görürse animasyon ORTADAN sıfırlanıyordu (boylam sekansında gözlendi).
   * Kamera çağrıları ref üzerinden yapılır, sekans kesintiye uğramaz.
   */
  const mapRef = useRef<MapLibreMap | null>(map);
  useEffect(() => {
    mapRef.current = map;
  }, [map]);

  const elapsedRef = useRef(0);
  const animationRaf = useRef(0);
  const projectionRaf = useRef(0);
  const firedCameras = useRef<Set<number>>(new Set());
  const [prefersReduced, setPrefersReduced] = useState(readReducedMotion);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // Kullanıcı "tekrar oynat"a bastıysa hareketi açıkça istemiştir.
  const reduced = prefersReduced && !userInitiated;

  /*
   * Oynatma isteği sayacı. Zaman çizelgesi YALNIZCA bu değere bakar; böylece
   * "ne zaman başlar" (görünürlük / replay) ile "nasıl akar" (rAF, gerçek
   * zaman) birbirinden tamamen ayrılır.
   */
  const [playToken, setPlayToken] = useState(0);
  const autoPlayedRef = useRef(false);

  /* OTOMATİK OYNATMA — yalnızca İLK kez görünür + boyanmış olduğunda. */
  useEffect(() => {
    if (!active || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    setPlayToken((value) => value + 1);
  }, [active]);

  /* REPLAY — buton `runId`'yi artırır. */
  useEffect(() => {
    if (runId > 0) setPlayToken((value) => value + 1);
  }, [runId]);

  /*
   * Harita hareket ettikçe yeniden projeksiyon — rAF ile throttle edilir ve
   * yalnızca harita yaklaşma bandındayken abone olunur.
   */
  useEffect(() => {
    if (!map || !projecting) return;

    const schedule = () => {
      if (projectionRaf.current) return;
      projectionRaf.current = requestAnimationFrame(() => {
        projectionRaf.current = 0;
        forceRender();
      });
    };

    // Bandda yeniden belirdiğimizde kadraj değişmiş olabilir: bir kez eşitle.
    schedule();

    const events = ["move", "zoom", "rotate", "pitch", "resize"] as const;
    events.forEach((event) => map.on(event, schedule));
    return () => {
      events.forEach((event) => map.off(event, schedule));
      if (projectionRaf.current) cancelAnimationFrame(projectionRaf.current);
      projectionRaf.current = 0;
    };
  }, [map, projecting]);

  /*
   * ZAMAN ÇİZELGESİ SÜRÜCÜSÜ.
   *
   * Bağımlılıklarında `active` YOKTUR — bu kasıtlıdır. Animasyon bir kez
   * başladıktan sonra scroll konumundan tamamen bağımsızdır: kullanıcı tekeri
   * bıraksa da, sahneden uzaklaşsa da sekans son karesine kadar akar. Bitince
   * `elapsedRef` `total` değerinde kalır, yani geri dönüldüğünde sahne son
   * hâliyle durur ve baştan oynamaz.
   */
  useEffect(() => {
    if (playToken === 0) return;

    firedCameras.current = new Set();
    elapsedRef.current = 0;

    const start = performance.now();

    const tick = (now: number) => {
      const value = Math.min(now - start, total);
      elapsedRef.current = value;

      // Adım başlarında kamerayı tetikle (her adım için yalnızca bir kez).
      let cursor = 0;
      spec.steps.forEach((step, index) => {
        const live = mapRef.current;
        if (live && step.camera && value >= cursor && !firedCameras.current.has(index)) {
          firedCameras.current.add(index);
          live.easeTo({
            center: step.camera.center,
            zoom: step.camera.zoom,
            duration: reduced ? Math.min(REDUCED_CAMERA_MS, step.camera.duration) : step.camera.duration,
            essential: true,
          });
        }
        cursor += step.d;
      });

      forceRender();
      if (value < total) animationRaf.current = requestAnimationFrame(tick);
    };

    animationRaf.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animationRaf.current);
      animationRaf.current = 0;
    };
  }, [playToken, total, spec, reduced]);

  const elapsed = elapsedRef.current;

  const project = useCallback(
    (at: LngLat) => {
      if (!map) return null;
      if (spec.globe && !onVisibleSide(map, at)) return null;
      const point = map.project(at);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
      return point;
    },
    [map, spec.globe],
  );

  if (!map) return null;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (const step of spec.steps) {
    const from = cursor;
    const to = cursor + step.d;
    cursor = to;
    if (!step.marks || elapsed <= from) continue;
    const p = elapsed >= to ? 1 : (elapsed - from) / (to - from);
    for (const mark of step.marks) {
      const node = renderMark(mark, p, project);
      if (node) nodes.push(node);
    }
  }

  return (
    <svg className={styles.mapTeachingOverlay} aria-hidden="true">
      {nodes}
    </svg>
  );
}

type Project = (at: LngLat) => { x: number; y: number } | null;

function renderMark(mark: Mark, p: number, project: Project): React.ReactNode {
  const q = easeOut(p);

  if (mark.t === "path") {
    const points = mark.pts.map(project);
    // Globe'da parçanın bir ucu arka yüzdeyse o segmenti hiç çizme.
    if (points.some((point) => point === null)) return null;
    const d =
      points
        .map((point, index) => `${index === 0 ? "M" : "L"}${point!.x.toFixed(1)} ${point!.y.toFixed(1)}`)
        .join(" ") + (mark.closed ? " Z" : "");

    /*
     * GERÇEK çizim: `pathLength=1` ile yol uzunluğu normalize edilir, tek bir
     * kesik (dash) baştan sona açılır. Böylece çizgi başlangıç noktasından
     * hedefe doğru AKAR — opaklık numarası değil. Çok noktalı rotalarda da
     * (boğazlar) aynı mekanizma segmenti uçtan uca ilerletir.
     */
    const drawing = q < 0.999;
    const dashProps = drawing
      ? { pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - q }
      : mark.dashed
        ? { strokeDasharray: "7 6" }
        : {};

    return (
      <g key={mark.id}>
        {mark.fill && (
          <path d={d} fill={mark.fill} stroke="none" opacity={(mark.fillOpacity ?? 0.15) * q} />
        )}
        <path
          d={d}
          fill="none"
          stroke="#10231f"
          strokeWidth={(mark.width ?? 2.4) + 3}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.5}
          {...dashProps}
        />
        <path
          d={d}
          fill="none"
          stroke={mark.color}
          strokeWidth={mark.width ?? 2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...dashProps}
        />
      </g>
    );
  }

  const at = project(mark.at);
  if (!at) return null;

  if (mark.t === "dot") {
    return (
      <circle
        key={mark.id}
        cx={at.x}
        cy={at.y}
        r={(mark.r ?? 5) * (0.45 + 0.55 * q)}
        fill={mark.color}
        stroke="#10231f"
        strokeWidth={1.8}
        opacity={q}
      />
    );
  }

  /*
   * Etiket yerleşimi: her etiket kendi yönünü taşır (üst/alt/sağ/sol).
   * Belirme sırasında yazı noktadan çıkıp yerine kayar (fade + slide), böylece
   * çizim akışını destekler; bir anda "pat" diye belirmez.
   */
  const offX = mark.dx ?? 0;
  const offY = mark.dy ?? -12;
  const x = at.x + offX * q;
  const y = at.y + offY * q;

  return (
    <g key={mark.id}>
      {mark.leader && (
        <line
          x1={at.x}
          y1={at.y}
          x2={at.x + offX * q * 0.76}
          y2={at.y + offY * q * 0.76}
          stroke={mark.color}
          strokeWidth={1}
          opacity={0.5 * q}
        />
      )}
      <text
        className={styles.mapOverlayLabel}
        x={x}
        y={y}
        fill={mark.color}
        fontSize={mark.size ?? 12}
        textAnchor={mark.anchor ?? "middle"}
        opacity={q}
      >
        {mark.text}
      </text>
    </g>
  );
}
