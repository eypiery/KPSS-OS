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
      <div className="app-page flex flex-1 flex-col items-center justify-center gap-2 text-center">
        <p className="app-eyebrow">Stratejik plan</p>
        <h1 className="app-page-heading mt-3">Program henüz hazır değil.</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Henüz program seed edilmedi. <code>npm run db:seed:program</code> komutunu çalıştırın.
        </p>
      </div>
    );
  }

  return (
    <div className="app-page flex flex-col gap-6">
      <header className="border-b border-[var(--app-line)] pb-6">
        <p className="app-eyebrow">Stratejik plan</p>
        <h1 className="app-page-heading mt-2.5">Sınav gününe giden bütün rota.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Günleri tek tek yönet; fazları, yükü ve dinlenme ritmini birlikte gör.
        </p>
      </header>
      <ProgramView days={days} />
    </div>
  );
}
