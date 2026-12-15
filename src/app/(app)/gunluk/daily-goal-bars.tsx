import { Check } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { DailyGoal } from "./data";

export function DailyGoalBars({ goals }: { goals: DailyGoal[] }) {
  if (goals.length === 0) {
    return <p className="text-sm leading-6 text-muted-foreground">Bugün için soru hedefi yok.</p>;
  }

  return (
    <div className="flex flex-col gap-3.5">
      {goals.map((g) => {
        const pct = g.target > 0 ? Math.min(100, (g.actual / g.target) * 100) : 0;
        const reached = g.target > 0 && g.actual >= g.target;
        return (
          <div key={g.subjectId} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">{g.subjectName}</span>
              <span
                className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                  reached ? "text-success" : "text-muted-foreground"
                }`}
              >
                {reached ? <Check className="size-3.5" aria-hidden="true" /> : null}
                {g.actual}/{g.target || "—"} soru
              </span>
            </div>
            <Progress value={pct} aria-label={`${g.subjectName} günlük soru hedefi`} className="h-2" />
          </div>
        );
      })}
    </div>
  );
}
