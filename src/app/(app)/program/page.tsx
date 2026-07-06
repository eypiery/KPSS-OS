import { getProgramOverview } from "./data";
import { ProgramView } from "./program-view";

/**
 * Çalışma Programı (Bölüm 6.3/15) — 82 günlük onaylı v3 programın canlı,
 * tek doğruluk kaynağı hâli. Takvim (ısı haritası) ve liste (faza göre
 * gruplu) görünümleri; her gün kendi detay sayfasına bağlanır.
 */
export default async function ProgramPage() {
  const days = await getProgramOverview();

  if (days.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <h1 className="text-2xl font-semibold">Program</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Henüz program seed edilmedi. <code>npm run db:seed:program</code> komutunu çalıştırın.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Program</h1>
      <ProgramView days={days} />
    </div>
  );
}
