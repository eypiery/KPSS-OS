export default function PostDetailLoading() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Gönderi yükleniyor">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="space-y-3 border-b border-[var(--app-line)] pb-5">
          <div className="skeleton h-3.5 w-28 rounded-md" />
          <div className="skeleton h-9 w-56 rounded-lg" />
        </div>
        <div className="skeleton h-52 rounded-xl border border-[var(--app-soft-line)]" />
        <div className="skeleton h-64 rounded-xl border border-[var(--app-soft-line)]" />
      </div>
    </div>
  );
}
