export default function KonuLoading() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 pb-24 sm:px-6 md:py-8" role="status" aria-label="Konu içeriği yükleniyor">
      <div className="skeleton h-4 w-64 max-w-full rounded" />
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-5">
        <div className="skeleton h-3.5 w-24 rounded" />
        <div className="skeleton h-9 w-96 max-w-full rounded-lg" />
      </div>
      <div className="flex flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-[var(--app-soft-line)] sm:p-8">
        <div className="skeleton h-5 w-3/4 rounded" />
        <div className="skeleton h-4 w-full rounded" />
        <div className="skeleton h-4 w-11/12 rounded" />
        <div className="skeleton h-4 w-5/6 rounded" />
        <div className="skeleton h-28 w-full rounded-lg" />
      </div>
    </div>
  );
}
