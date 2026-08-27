/** Oyun Merkezi yüklenirken — hero'nun iskeleti (Bölüm 26.2). */
export default function OyunLoading() {
  return (
    <div className="app-page flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div className="skeleton h-4 w-28 rounded-md" />
        <div className="skeleton h-9 w-72 max-w-full rounded-md" />
      </div>
      <div className="skeleton h-64 rounded-2xl border border-border" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton h-20 rounded-xl border border-border" />
        ))}
      </div>
    </div>
  );
}
