export function MiniSummary({ points }: { points: string[] }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-5">
      <h2 className="font-heading text-sm font-semibold text-primary">1 Dakikada Özet</h2>
      <ul className="flex flex-col gap-1.5">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-1.5 text-sm">
            <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
}
