import "../oyun.css";

export default function HizliTurLoading() {
  return (
    <div className="oyun-arena" role="status" aria-label="Hızlı Tur yükleniyor">
      <div className="oyun-shell oyun-stage">
        <div className="flex flex-col gap-6">
          <div className="skeleton h-4 w-28 rounded-md" />
          <div className="skeleton h-10 w-56 max-w-full rounded-md" />
          <div className="skeleton h-16 w-full max-w-lg rounded-md" />
          <div className="skeleton h-12 w-36 rounded-lg" />
          <div className="border-t border-[var(--oyun-line)] pt-6">
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton h-10 w-28 rounded-full" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
