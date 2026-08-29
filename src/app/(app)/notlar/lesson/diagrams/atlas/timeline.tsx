/**
 * AtlasTimeline — harita-dışı, yatay kronoloji şeridi.
 *
 * Kural setinde açıkça istenen ("marker, ok, bölge boyama, highlight, zaman
 * çizgisi") ama v3.1'de (`real-map-utils.tsx`) karşılığı olmayan tek öğe.
 * Bkz. docs/architecture/atlas-teaching-system.md §5.5.
 *
 * Numaralandırma haritadaki `GeoNumberBadge` sırasıyla EŞLEŞMELİDİR — mekân
 * ve zaman aynı numarayla birbirine bağlanır. Düz HTML/CSS; harita motoru
 * ya da JS animasyonu yok.
 */

export interface AtlasTimelineItem {
  number: number;
  label: string;
  date: string;
}

export function AtlasTimeline({
  items,
  color,
}: {
  items: ReadonlyArray<AtlasTimelineItem>;
  color: string;
}) {
  return (
    <ol className="flex w-full items-start gap-0 overflow-x-auto rounded-2xl border border-border bg-card p-4">
      {items.map((item, i) => (
        <li key={item.number} className="flex min-w-[132px] flex-1 items-start gap-0">
          <div className="flex flex-col items-center">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold"
              style={{ backgroundColor: color, color: "var(--background)" }}
            >
              {item.number}
            </span>
            <div className="flex flex-col items-center gap-0.5 px-2 pt-2 text-center">
              <span className="text-[16px] leading-tight font-semibold text-foreground">{item.label}</span>
              <span className="text-[13px] text-muted-foreground">{item.date}</span>
            </div>
          </div>
          {i < items.length - 1 && <div className="mt-4 h-px flex-1 shrink-0" style={{ backgroundColor: color, opacity: 0.35 }} />}
        </li>
      ))}
    </ol>
  );
}
