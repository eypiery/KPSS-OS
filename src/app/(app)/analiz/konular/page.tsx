import { getKonularData } from "./data";
import { KonularClient } from "./konular-client";

/** Bölüm 6.5 — Konular: ders→konu hakimiyet haritası. */
export default async function KonularPage() {
  const items = await getKonularData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="border-b border-[var(--app-line)] pb-7"><p className="app-eyebrow">Stratejik analiz</p><h1 className="app-page-heading mt-3">Konu hakimiyetinin gerçek tablosu.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Güçlü alanları koru, düşük hakimiyeti sıradaki çalışma kararına taşı.</p></header>
      <KonularClient initialItems={items} />
    </div>
  );
}
