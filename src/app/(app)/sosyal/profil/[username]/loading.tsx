export default function ProfileLoading() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Profil yükleniyor">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="skeleton h-48 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="space-y-4">
          <div className="skeleton h-40 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-40 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
      </div>
    </div>
  );
}
