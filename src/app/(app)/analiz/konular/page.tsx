import { getKonularData } from "./data";
import { KonularClient } from "./konular-client";

/** Bölüm 6.5 — Konular: ders→konu hakimiyet haritası. */
export default async function KonularPage() {
  const items = await getKonularData();

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-lg font-medium">Konular</h1>
      <KonularClient initialItems={items} />
    </div>
  );
}
