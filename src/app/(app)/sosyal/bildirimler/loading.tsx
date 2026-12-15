export default function NotificationsLoading() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Bildirimler yükleniyor">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="space-y-3 border-b border-[var(--app-line)] pb-6">
          <div className="skeleton h-3.5 w-28 rounded-md" />
          <div className="skeleton h-9 w-56 rounded-lg" />
          <div className="skeleton h-4 w-72 max-w-full rounded-md" />
        </div>
        <div className="space-y-3">
          <div className="skeleton h-20 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-20 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-20 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-20 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
      </div>
    </div>
  );
}
