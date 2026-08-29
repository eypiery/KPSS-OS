"use client";

import dynamic from "next/dynamic";

/**
 * `AtlasMap`'in tembel-yüklenen (lazy) sürümü. MapLibre GL JS kütüphanesi
 * tek başına ~240KB'lık bir istemci paketi ekliyor; her Tarih/Coğrafya
 * konu sayfası harita kullandığı için bu, sayfa ilk yüklemesini
 * yavaşlatmaması gereken bir maliyettir. `next/dynamic` + `ssr: false` ile
 * kütüphane yalnızca istemci tarafında, gerçekten bir harita render
 * edileceği an talep üzerine indirilir; sayfanın geri kalanı (metin,
 * rozetler, mini soru vb.) bunu beklemeden anında görünür.
 */
export const LazyAtlasMap = dynamic(() => import("./atlas-map").then((m) => m.AtlasMap), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full" style={{ minHeight: 380 }} />,
});
