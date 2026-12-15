export default function DersLoading() {
  return (
    <div className="app-page flex flex-col gap-6" role="status" aria-label="Konu listesi yükleniyor">
      <div className="skeleton h-4 w-44 rounded" />
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-6">
        <div className="skeleton h-3.5 w-28 rounded" />
        <div className="skeleton h-9 w-56 rounded-lg" />
        <div className="skeleton h-4 w-80 max-w-full rounded" />
      </div>

      <div className="skeleton h-10 w-full rounded-lg sm:w-80" />

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-[var(--app-soft-line)]">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="border-b border-[var(--app-soft-line)] px-4 py-3.5 last:border-b-0">
            <div className="skeleton h-5 w-3/4 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
