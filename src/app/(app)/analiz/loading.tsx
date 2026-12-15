export default function AnalizLoading() {
  return (
    <div className="app-page flex flex-col gap-7" aria-busy="true" aria-label="Analiz yükleniyor">
      <div className="border-b border-[var(--app-line)] pb-7">
        <div className="skeleton h-3 w-28 rounded" />
        <div className="skeleton mt-3 h-9 w-72 max-w-full rounded-md" />
        <div className="skeleton mt-3 h-4 w-96 max-w-full rounded" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="skeleton h-48 rounded-xl border border-[var(--app-soft-line)]"
          />
        ))}
      </div>
    </div>
  );
}