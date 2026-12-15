export default function NotlarLoading() {
  return (
    <div className="app-page flex flex-col gap-7" role="status" aria-label="Çalışma notları yükleniyor">
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-7">
        <div className="skeleton h-3.5 w-36 rounded" />
        <div className="skeleton h-9 w-80 max-w-full rounded-lg" />
        <div className="skeleton h-4 w-96 max-w-full rounded" />
      </div>

      <div className="skeleton h-16 w-full rounded-xl" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="skeleton h-36 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
