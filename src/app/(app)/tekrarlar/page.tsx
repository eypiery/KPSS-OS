import { getTekrarlarData } from "./data";
import { TekrarlarClient } from "./tekrarlar-client";

/**
 * Bölüm 6.7/15.3 — Aralıklı Tekrar: bugünün kuyruğu + tam ekran tekrar akışı.
 */
export default async function TekrarlarPage() {
  const data = await getTekrarlarData();
  return <TekrarlarClient initialQueue={data.queue} totalDue={data.totalDue} />;
}
