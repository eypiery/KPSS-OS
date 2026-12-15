export default function DiscoverLoading() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Keşfet sayfası yükleniyor">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="space-y-3 border-b border-[var(--app-line)] pb-6">
          <div className="skeleton h-3.5 w-24 rounded-md" />
          <div className="skeleton h-9 w-48 rounded-lg" />
          <div className="skeleton h-4 w-72 max-w-full rounded-md" />
        </div>
        <div className="skeleton h-12 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
        <div className="space-y-4">
          <div className="skeleton h-44 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-44 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
      </div>
    </div>
  );
}
