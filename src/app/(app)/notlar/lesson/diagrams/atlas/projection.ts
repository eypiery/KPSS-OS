import type { BaseMapBounds } from "./base-maps";

export type Projector = (lat: number, lon: number) => { x: number; y: number };

/**
 * Doğrusal enlem/boylam → SVG viewBox pikseli. Yalnızca equirectangular
 * kaynaklar için (bkz. base-maps.ts §3.4).
 *
 * Bilinçli olarak React Context KULLANMIYORUZ: `Context.Provider` yalnızca
 * Client Component'lerde render edilebilir (RSC kısıtı), bu da tüm harita
 * ağacını "use client" yapardı — tam olarak MapLibre'den kurtulurken
 * kaçındığımız şey. Bunun yerine `AtlasCanvas` bu projektörü render-prop
 * (children-as-function) ile geçirir; her overlay primitifi `project` prop'unu
 * açıkça alır. Sonuç: sıfır istemci JS, v3.1'e göre tek fazlalık — bir prop.
 */
export function createProjector(bounds: BaseMapBounds, pixelSize: { width: number; height: number }): Projector {
  const { latMax, latMin, lonMin, lonMax } = bounds;
  return (lat, lon) => ({
    x: ((lon - lonMin) / (lonMax - lonMin)) * pixelSize.width,
    y: ((latMax - lat) / (latMax - latMin)) * pixelSize.height,
  });
}
