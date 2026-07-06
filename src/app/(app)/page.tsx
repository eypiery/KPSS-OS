/**
 * Boş Dashboard kabuğu (Bölüm 6.1, S0 kapsamı). Widget'lar
 * (Bugünün Emri, Tekrar Kuyruğu, Unutma Riski, Trend, Hafta Özeti,
 * Disiplin Halkası) S2'de eklenir — bu sayfa yalnızca iskelet + boş durumdur.
 */
export default function DashboardPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Bugünün emri, tekrar kuyruğu ve hafta özeti widget&apos;ları yakında burada
        olacak.
      </p>
    </div>
  );
}
