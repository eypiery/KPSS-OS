"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Map as MapLibreMap, NavigationControl } from "maplibre-gl";
import type { LessonMapConfig } from "./types";
import { FLAT_STYLE_URL, GLOBE_STYLE_URL } from "./map-styles";
import { mapPool } from "./map-pool";

/**
 * Haritayı görünüme girmeden ÖNCE oluştur: ölçülen ilk görünür render süresi
 * yazılım render altında ~8.1 saniye. Erken başlatmazsak öğrenci sahneye
 * geldiğinde boş kutu görüyor.
 *
 * 1100 → 900: bu bant doğrudan EŞZAMANLI CANLI HARİTA SAYISINI belirliyor.
 * 1920×957 ekranda bölüm aralığı ~790 px; 1100 px'lik bant ~4 harita
 * çerçevesini aynı anda kapsıyor ve havuz limiti de bu yüzden 6'da tutuluyordu.
 * 900 px bant ~3,5 çerçeveye denk geliyor; limit 4'e inebiliyor ve aşağı
 * kaydırırken hâlâ bir tam bölüm önden hazırlık yapılıyor.
 */
const APPROACH_MARGIN = "900px 0px";

/**
 * Kurtarma nabzı için TEK paylaşılan zamanlayıcı.
 *
 * PERFORMANS: eskiden her harita kendi `setInterval`ini kuruyordu — sayfada 9
 * harita olduğu için saniyede 9 ayrı zamanlayıcı uyanıyordu. Tek zamanlayıcı
 * aynı işi yapar, uyanma sayısı 9 → 1'e iner.
 */
const recoveryTasks = new Set<() => void>();
let recoveryTimer = 0;

function addRecoveryTask(task: () => void): () => void {
  recoveryTasks.add(task);
  if (!recoveryTimer) {
    recoveryTimer = window.setInterval(() => {
      recoveryTasks.forEach((run) => run());
    }, 1500);
  }
  return () => {
    recoveryTasks.delete(task);
    if (recoveryTasks.size === 0 && recoveryTimer) {
      clearInterval(recoveryTimer);
      recoveryTimer = 0;
    }
  };
}

/** Animasyon "1 piksel göründü" ile değil, sahne gerçekten okunur olunca başlar. */
const ACTIVE_RATIO = 0.35;
/**
 * Histerezis: bir kez başlayan sahne, oran 0.35 sınırında salındığında
 * kapanıp animasyonu baştan başlatmasın diye ancak neredeyse tamamen ekrandan
 * çıkınca pasifleşir.
 */
const INACTIVE_RATIO = 0.05;

/**
 * Ekranda GERÇEKTEN görüntü var mı?
 *
 * ÖLÇÜM: globe stilinde `isStyleLoaded()` ve `areTilesLoaded()` hiçbir zaman
 * true olmuyor — çünkü `maptiler_planet` ve `terrain-rgb-v2` kaynakları
 * tamamlanmıyor. Ama görünen uydu görüntüsünü taşıyan `satellite` kaynağı
 * yükleniyor. Düz sahnelerde ise `areTilesLoaded()` düzgün çalışıyor.
 * Bu yüzden ikisinden biri yeterlidir; kör zamanlayıcı kullanılmaz.
 */
function imageryReady(map: MapLibreMap): boolean {
  if (map.areTilesLoaded()) return true;
  try {
    return map.isSourceLoaded("satellite");
  } catch {
    return false;
  }
}

interface UseLessonMapResult {
  containerRef: RefObject<HTMLDivElement | null>;
  map: MapLibreMap | null;
  /** Gerçek bir render frame'i alındı ve canvas ölçülü — skeleton bunun üzerine kalkar. */
  isLoaded: boolean;
  /** Uydu görüntüsü gerçekten geldi — öğretim animasyonunun ön koşulu. */
  isPainted: boolean;
  /** Sahne ekranda anlamlı ölçüde görünür — animasyon tetikleyicisi. */
  isActive: boolean;
  /**
   * Harita yaklaşma bandında mı? Öğretim katmanı, uzaktaki haritalar için
   * projeksiyon dinleyicilerini hiç kurmasın diye bunu kullanır.
   */
  isNear: boolean;
  hasAnimation: boolean;
  runId: number;
  /**
   * Bu oynatma kullanıcının açık isteğiyle mi başladı? `prefers-reduced-motion`
   * yalnızca KENDİLİĞİNDEN başlayan hareketi kısıtlar; kullanıcı "tekrar oynat"a
   * bastığında hareketi bilerek talep etmiştir ve animasyon tam hızda oynar.
   */
  userInitiated: boolean;
  replay: () => void;
}

export function useLessonMap(config: LessonMapConfig): UseLessonMapResult {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  /** Kesişim durumları ref'te tutulur — observer sırası ile kayıt sırası yarışıyor. */
  const inApproachRef = useRef(false);
  const visibleRef = useRef(false);
  const createMapRef = useRef<() => void>(() => {});

  const [isLoaded, setIsLoaded] = useState(false);
  const [isPainted, setIsPainted] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isNear, setIsNear] = useState(false);
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const [runId, setRunId] = useState(0);
  const [userInitiated, setUserInitiated] = useState(false);

  const destroyMap = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    mapRef.current = null;
    mapPool.unregister(config.id);
    map.remove();
    setIsLoaded(false);
    setIsPainted(false);
    setMapInstance(null);
  }, [config.id]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const createMap = () => {
      if (mapRef.current) return;
      const globe = config.mode === "globe";

      // Constructor'da BİLEREK `bounds` / `maxBounds` / `minZoom` YOK.
      // Eski kod bunları birlikte veriyordu; fitBounds'un hesapladığı zoom
      // (~3.86) constructor'daki minZoom (4.2) tarafından yukarı itiliyor ve
      // çerçeveleme bozuluyordu. Sınırlar artık çerçeveleme oturduktan SONRA
      // uygulanıyor (aşağıya bakınız).
      const map = new MapLibreMap({
        container: el,
        style: globe ? GLOBE_STYLE_URL : FLAT_STYLE_URL,
        center: config.center,
        zoom: config.zoom,
        pitch: globe ? config.pitch ?? 0 : 0,
        bearing: globe ? config.bearing ?? 0 : 0,
        renderWorldCopies: false,
        attributionControl: false,
        fadeDuration: 0,
        interactive: !config.locked,
      });

      mapRef.current = map;
      if (!config.locked) {
        map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
      }

      map.once("style.load", () => {
        if (mapRef.current !== map) return;
        if (config.fitBoundsTo) {
          map.fitBounds(config.fitBoundsTo, { padding: config.fitBoundsPadding ?? 48, duration: 0 });
          // minZoom, fitlenen zoom'un ALTINDA olmalı — aksi halde çerçeve kırpılır.
          map.setMinZoom(Math.max(0, map.getZoom() - 0.75));
        } else if (config.minZoom !== undefined) {
          map.setMinZoom(config.minZoom);
        }
        if (config.maxZoom !== undefined) map.setMaxZoom(config.maxZoom);
        if (config.maxBounds) map.setMaxBounds(config.maxBounds);
      });

      /**
       * GERÇEK ready kriteri. `style.load` (~167 ms) çok erken geliyor ve
       * skeleton'ı 8 saniye erken kaldırıyordu. `idle`/`load` ise hiç
       * tetiklenmiyor. Piksel okuma da güvenilmez (MapLibre 6'da
       * `preserveDrawingBuffer` yok → canvas okuması hep siyah döner).
       *
       * Kalan güvenilir sinyaller, hepsi birlikte:
       *   1) gerçek bir `render` olayı geldi,
       *   2) canvas DOM'da ve ölçüsü > 0,
       *   3) `imageryReady()` — yani ekranda gerçekten GÖRÜNTÜ var,
       *   4) bir sonraki frame beklendi.
       *
       * (3) olmadan skeleton kalkıyor ama harita bomboş kalıyordu; hero'da
       * dünya→Türkiye animasyonu da boyanmamış harita üzerinde oynuyordu.
       */
      let ready = false;
      let painted = false;
      const onRender = () => {
        if (mapRef.current !== map) return;
        const canvas = map.getCanvas();
        if (!canvas || !canvas.isConnected || canvas.width === 0 || canvas.height === 0) return;

        // 1) Gerçek bir kare boyandı → skeleton kalkar. Harita bundan sonra
        //    karo karo dolar; kullanıcı bir dakika spinner izlemez.
        if (!ready) {
          ready = true;
          requestAnimationFrame(() => {
            if (mapRef.current !== map) return;
            setIsLoaded(true);
            setMapInstance(map);
            mapPool.markRendered(config.id);
          });
        }

        // 2) Görüntü gerçekten geldi → öğretim animasyonu ancak şimdi başlar,
        //    böylece hero'da "önce dünya" aşaması boş harita üzerinde geçmez.
        if (!painted && imageryReady(map)) {
          painted = true;
          map.off("render", onRender);
          if (mapRef.current === map) setIsPainted(true);
        }
      };
      map.on("render", onRender);

      map.on("error", (event) => {
        console.warn(`Harita hatasi (${config.id})`, event.error);
      });

      mapPool.register(config.id, destroyMap, {
        pinned: config.pinned,
        visible: visibleRef.current,
        near: inApproachRef.current,
      });
    };

    createMapRef.current = createMap;

    const approachObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          inApproachRef.current = entry.isIntersecting;
          setIsNear(entry.isIntersecting);
          mapPool.setNear(config.id, entry.isIntersecting);
          if (!entry.isIntersecting) continue;
          createMap();
          mapPool.touch(config.id);
        }
      },
      { rootMargin: APPROACH_MARGIN, threshold: 0 },
    );

    /**
     * Görünürlük artık YOK ETME tetiklemez — yalnızca havuzdaki tazelik
     * sırasını (LRU) ve animasyon aktifliğini günceller. Yok etme kararı
     * tamamen havuz baskısına aittir ve render etmemiş haritaya dokunmaz.
     */
    const activeObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const ratio = entry.intersectionRatio;
          const visible = visibleRef.current ? ratio > INACTIVE_RATIO : ratio >= ACTIVE_RATIO;
          visibleRef.current = visible;
          setIsActive(visible);
          mapPool.setVisible(config.id, visible);
        }
      },
      { threshold: [0, INACTIVE_RATIO, ACTIVE_RATIO, 0.6, 1] },
    );

    approachObserver.observe(el);
    activeObserver.observe(el);

    return () => {
      approachObserver.disconnect();
      activeObserver.disconnect();
      destroyMap();
    };
  }, [config, destroyMap]);

  /**
   * Kurtarma nabzı. Havuz baskısıyla yok edilmiş bir harita, kullanıcı ona
   * baktığında yeniden kurulmalı. IntersectionObserver yalnızca kesişim
   * DEĞİŞTİĞİNDE tetiklendiği için, ekranda duran bir öğe için yeni bir olay
   * gelmiyordu — ölçümde tam ekran görünür (`ratio: 1`) bir sahnenin haritası
   * hiç geri gelmedi. Bu saniyelik kontrol readiness ölçmez; yalnızca
   * "görünür ama haritası yok" durumunu onarır ve harita varken hiçbir şey
   * yapmaz.
   */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // Harita yerindeyse ölçüm bile yapılmaz — `getBoundingClientRect` zorunlu
    // layout tetiklediği için scroll sırasında bedava olmamalı.
    return addRecoveryTask(() => {
      if (mapRef.current) return;
      const rect = el.getBoundingClientRect();
      const near = rect.top < window.innerHeight + 600 && rect.bottom > -600;
      if (near) createMapRef.current();
    });
  }, []);

  /**
   * Replay yalnızca zaman çizelgesini değil KAMERAYI da sıfırlar. Aksi halde
   * harita animasyonun bittiği kadrajda kalıyor ve "geniş kadrajdan Türkiye'ye
   * yaklaşma" adımı hiç oynamıyordu (hedefe zaten varılmış oluyor).
   */
  const replay = useCallback(() => {
    const map = mapRef.current;
    if (map) {
      map.stop();
      if (config.fitBoundsTo) {
        map.fitBounds(config.fitBoundsTo, { padding: config.fitBoundsPadding ?? 48, duration: 0 });
      } else {
        map.jumpTo({ center: config.center, zoom: config.zoom });
      }
    }
    setUserInitiated(true);
    setRunId((value) => value + 1);
  }, [config]);

  return {
    containerRef,
    map: mapInstance,
    isLoaded,
    isPainted,
    isActive,
    isNear,
    hasAnimation: Boolean(config.animation),
    runId,
    userInitiated,
    replay,
  };
}
