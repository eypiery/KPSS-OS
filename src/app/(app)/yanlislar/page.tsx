import { getYanlislarData } from "./data";
import { YanlislarClient } from "./yanlislar-client";

/**
 * Bölüm 6.8/15.4 — Yanlış Defteri: filtre çubuğu + kompakt kart ızgarası +
 * ekleme dialog'u (metin-only, RT2-14).
 */
export default async function YanlislarPage() {
  const data = await getYanlislarData();
  return <YanlislarClient initialItems={data.items} subjects={data.subjects} topics={data.topics} />;
}
