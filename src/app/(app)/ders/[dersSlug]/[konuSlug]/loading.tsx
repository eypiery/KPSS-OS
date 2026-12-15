export default function DersKonuLoading() {
  return (
    <div className="app-page flex flex-col gap-6" role="status" aria-label="İnteraktif ders yükleniyor">
      <div className="skeleton h-3.5 w-32 rounded" />
      <div className="skeleton h-12 w-96 max-w-full rounded-lg" />
      <div className="skeleton h-72 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="skeleton h-40 rounded-xl" />
        <div className="skeleton h-40 rounded-xl" />
      </div>
    </div>
  );
}
