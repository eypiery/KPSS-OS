export default function GunlukLoading() {
  return (
    <div className="app-page flex flex-col gap-6" aria-busy="true" aria-label="Günlük çalışma yükleniyor">
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-6">
        <div className="skeleton h-3.5 w-24 rounded-md" />
        <div className="skeleton h-9 w-80 max-w-full rounded-lg" />
        <div className="skeleton h-4 w-96 max-w-full rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr_1.25fr_0.85fr]">
        <div className="skeleton h-72 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="skeleton h-96 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="skeleton h-72 rounded-xl border border-[var(--app-soft-line)]" />
      </div>
    </div>
  );
}
