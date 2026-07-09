/**
 * Bölüm 23.3 — `(app)` grubundaki tüm sayfalar için ortak anlık yükleme
 * durumu. Next.js bunu ilgili sayfa segmentinin etrafına otomatik `Suspense`
 * sınırı olarak uygular; kabuk (üst çubuk/sidebar) zaten kendi verisiyle
 * ayrı render olduğundan burada yalnızca içerik alanı için nötr bir iskelet
 * yeterli (Bölüm 26.2: yükleme durumu her sprint'in DoD'si).
 */
export default function AppLoading() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="skeleton h-6 w-40 rounded-md" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton h-32 rounded-lg border border-border" />
        ))}
      </div>
    </div>
  );
}
