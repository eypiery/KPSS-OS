export default function ProgramDayLoading() {
  return (
    <div className="app-page flex flex-col gap-6" aria-busy="true" aria-label="Program günü yükleniyor">
      <div className="skeleton h-6 w-36 rounded-md" />
      <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-6">
        <div className="skeleton h-3.5 w-28 rounded-md" />
        <div className="skeleton h-9 w-72 max-w-full rounded-lg" />
      </div>
      <div className="skeleton h-56 rounded-xl border border-[var(--app-soft-line)]" />
    </div>
  );
}
