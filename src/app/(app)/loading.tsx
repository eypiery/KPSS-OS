/**
 * Bölüm 23.3 — `(app)` grubundaki tüm sayfalar için ortak anlık yükleme
 * durumu. Next.js bunu ilgili sayfa segmentinin etrafına otomatik `Suspense`
 * sınırı olarak uygular; kabuk (üst çubuk/sidebar) zaten kendi verisiyle
 * ayrı render olduğundan burada yalnızca içerik alanı için nötr bir iskelet
 * yeterli (Bölüm 26.2: yükleme durumu her sprint'in DoD'si).
 */
export default function AppLoading() {
  return (
    <div className="app-page flex flex-col gap-6" aria-busy="true" aria-label="İçerik yükleniyor">
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-6">
        <div className="skeleton h-3.5 w-24 rounded-md" />
        <div className="skeleton h-9 w-72 max-w-full rounded-lg" />
        <div className="skeleton h-4 w-96 max-w-full rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
        ))}
      </div>
    </div>
  );
}
