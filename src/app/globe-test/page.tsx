"use client";

/**
 * GEÇİCİ TEŞHİS SAYFASI — production değildir, COG-01 import zincirine bağlı
 * değildir. Tek amacı şu soruyu izole olarak cevaplamak:
 *
 *   "MapLibre + mevcut MapTiler globe style'ı, tek başına gerçekten 3D globe
 *    render ediyor mu?"
 *
 * Bu yüzden burada BİLEREK yok: map pool, IntersectionObserver, animasyon,
 * fitBounds/maxBounds/minZoom, teaching layer, sahne kurulumu, replay,
 * birden çok harita. Sadece bir div + bir Map instance + style'ın kendi
 * projection'ı.
 *
 * Teşhis bittiğinde bu dosya silinecektir.
 */

import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { GLOBE_STYLE_URL } from "@/features/cog01/_lib/map-styles";

interface Sample {
  at: string;
  distinctColors: number;
  avgLuma: number;
  nonBlackRatio: number;
}

interface Report {
  keyPresent: boolean;
  styleHttp?: string;
  styleProjection?: string;
  timings: Record<string, number>;
  canvas?: { cssWidth: number; cssHeight: number; bufferWidth: number; bufferHeight: number };
  glRenderer?: string;
  contextLost: boolean;
  errors: string[];
  samples: Sample[];
  projectionInUse?: string;
}

export default function GlobeTestPage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [report, setReport] = useState<Report>({
    keyPresent: false,
    timings: {},
    contextLost: false,
    errors: [],
    samples: [],
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = (patch: Partial<Report> | ((prev: Report) => Report)) =>
      setReport((prev) => (typeof patch === "function" ? patch(prev) : { ...prev, ...patch }));

    // Key'in kendisi asla loglanmaz/gösterilmez — yalnızca var olup olmadığı.
    update({ keyPresent: /[?&]key=.+$/.test(GLOBE_STYLE_URL) && !GLOBE_STYLE_URL.endsWith("key=") });

    fetch(GLOBE_STYLE_URL)
      .then(async (response) => {
        const json = response.ok ? await response.json() : null;
        update({
          styleHttp: String(response.status),
          styleProjection: json?.projection?.type ?? "(yok)",
        });
      })
      .catch((error) => update((prev) => ({ ...prev, errors: [...prev.errors, `style fetch: ${String(error)}`] })));

    const t0 = performance.now();
    const mark = (name: string) =>
      update((prev) =>
        prev.timings[name] === undefined
          ? { ...prev, timings: { ...prev.timings, [name]: Math.round(performance.now() - t0) } }
          : prev,
      );

    // NOT: MapLibre 6'da `preserveDrawingBuffer` seçeneği YOK. Bu yüzden
    // canvas'tan `drawImage`/`getImageData` ile piksel okumak compositing
    // sonrası siyah döner — yani "piksel örneği siyah" bulgusu "hiç render
    // olmadı" ANLAMINA GELMEZ. Aşağıdaki sample() sonuçları bu nedenle
    // güvenilmezdir; tek geçerli kanıt gözle/screenshot doğrulamasıdır.
    const map = new MapLibreMap({
      container: el,
      style: GLOBE_STYLE_URL,
      center: [15, 30],
      zoom: 1.2,
      attributionControl: false,
    });

    mark("constructor");

    map.once("style.load", () => mark("style.load"));
    map.once("load", () => mark("load"));
    map.once("render", () => mark("ilk render"));
    map.once("idle", () => {
      mark("idle");
      window.setTimeout(() => sample("idle"), 60);
    });
    map.on("error", (event) =>
      update((prev) => ({ ...prev, errors: [...prev.errors, String(event.error?.message ?? event.error ?? "bilinmeyen")] })),
    );

    const canvas = map.getCanvas();
    const onLost = () => update({ contextLost: true });
    canvas.addEventListener("webglcontextlost", onLost);

    function sample(at: string) {
      try {
        const source = map.getCanvas();
        const probe = document.createElement("canvas");
        probe.width = 60;
        probe.height = 60;
        const ctx = probe.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(source, 0, 0, 60, 60);
        const data = ctx.getImageData(0, 0, 60, 60).data;
        const colors = new Set<string>();
        let luma = 0;
        let nonBlack = 0;
        const pixels = 60 * 60;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          colors.add(`${r},${g},${b}`);
          luma += (r + g + b) / 3;
          if (r + g + b > 24) nonBlack++;
        }
        const gl = source.getContext("webgl2") as WebGL2RenderingContext | null;
        const debug = gl?.getExtension("WEBGL_debug_renderer_info");
        update((prev) => ({
          ...prev,
          glRenderer: debug && gl ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : prev.glRenderer,
          canvas: {
            cssWidth: Math.round(source.getBoundingClientRect().width),
            cssHeight: Math.round(source.getBoundingClientRect().height),
            bufferWidth: source.width,
            bufferHeight: source.height,
          },
          projectionInUse: (() => {
            try {
              const p = map.getProjection?.();
              return typeof p === "string" ? p : (p as { type?: string } | undefined)?.type ?? "(bilinmiyor)";
            } catch {
              return "(okunamadi)";
            }
          })(),
          samples: [
            ...prev.samples,
            {
              at,
              distinctColors: colors.size,
              avgLuma: Math.round(luma / pixels),
              nonBlackRatio: Math.round((nonBlack / pixels) * 100),
            },
          ],
        }));
      } catch (error) {
        update((prev) => ({ ...prev, errors: [...prev.errors, `sample: ${String(error)}`] }));
      }
    }

    const timers = [3000, 6000, 10000, 15000].map((ms) => window.setTimeout(() => sample(`${ms / 1000}s`), ms));

    return () => {
      timers.forEach(clearTimeout);
      canvas.removeEventListener("webglcontextlost", onLost);
      map.remove();
    };
  }, []);

  return (
    <div style={{ background: "#10231f", color: "#f6f4ed", minHeight: "100vh", padding: 20, fontFamily: "monospace" }}>
      <h1 style={{ fontSize: 18, margin: "0 0 12px" }}>İzole MapLibre + MapTiler globe testi</h1>
      <div
        ref={containerRef}
        style={{ width: 640, height: 520, border: "1px solid #ffffff30", borderRadius: 12, overflow: "hidden" }}
      />
      <pre
        id="globe-test-report"
        style={{ marginTop: 16, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-wrap", maxWidth: 900 }}
      >
        {JSON.stringify(report, null, 2)}
      </pre>
    </div>
  );
}
