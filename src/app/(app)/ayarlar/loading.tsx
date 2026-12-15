export default function AyarlarLoading() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Ayarlar yükleniyor">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="space-y-3 border-b border-[var(--app-line)] pb-6">
          <div className="skeleton h-3.5 w-32 rounded-md" />
          <div className="skeleton h-9 w-40 rounded-lg" />
          <div className="skeleton h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="skeleton h-80 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="skeleton h-56 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
      </div>
    </div>
  );
}
