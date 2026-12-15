import { cn } from "@/lib/utils";

/**
 * Bölüm 13.2 — özel bileşen: Disiplin Halkası. Saf SVG, sunucu bileşeni
 * (istemci JS gerekmez). `score` doğrudan bir prop olarak akıtılır —
 * bileşen skorun kaynağını bilmez/hesaplamaz (RT2-13: nötr günde `null`
 * olabilir, halka boş/nötr görünür). DAILY-METRICS-NONCRON-CUTOVER-A:
 * çağıran taraf (Dashboard) `score`'u artık Core `daily_metrics`ten değil,
 * Planner API + Progress API'den canlı türetir (bkz. `dashboard-data.ts`,
 * `lib/derived-daily-metrics.ts`). Dolum animasyonu Bölüm 16'da tanımlı:
 * "SVG stroke-dashoffset dolum, 600ms" — yalnızca CSS `@keyframes`
 * (`globals.css`), JS kütüphanesi yok (RT2-19).
 */
export function DisiplinHalkasi({ score, className }: { score: number | null; className?: string }) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const clamped = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      className={cn("relative flex size-24 items-center justify-center rounded-full bg-[var(--app-surface)]", className)}
      aria-label={score !== null ? `Disiplin skoru ${score} / 100` : "Disiplin skoru henüz hesaplanmadı"}
    >
      <svg viewBox="0 0 100 100" className="size-24 -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} strokeWidth="8" className="fill-none stroke-[var(--app-soft-line)]" />
        {score !== null && (
          <circle
            cx="50"
            cy="50"
            r={radius}
            strokeWidth="8"
            strokeLinecap="round"
            className="animate-[disiplin-fill_600ms_ease-out_forwards] fill-none stroke-primary"
            style={
              {
                strokeDasharray: circumference,
                strokeDashoffset: offset,
                "--disiplin-from": circumference,
                "--disiplin-to": offset,
              } as React.CSSProperties
            }
          />
        )}
      </svg>
      <span className="absolute rounded-full bg-[var(--app-surface)] px-2 py-0.5 font-heading text-xl font-semibold text-foreground tabular-nums">
        {score !== null ? score : "—"}
      </span>
    </div>
  );
}
