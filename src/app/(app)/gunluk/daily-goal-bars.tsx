import { Progress } from "@/components/ui/progress";
import type { DailyGoal } from "./data";

export function DailyGoalBars({ goals }: { goals: DailyGoal[] }) {
  if (goals.length === 0) {
    return <p className="text-sm text-muted-foreground">Bugün için soru hedefi yok.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {goals.map((g) => (
        <div key={g.subjectId} className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span>{g.subjectName}</span>
            <span className="tabular-nums text-muted-foreground">
              {g.actual}/{g.target || "—"}
            </span>
          </div>
          <Progress value={g.target > 0 ? Math.min(100, (g.actual / g.target) * 100) : 0} className="h-1.5" />
        </div>
      ))}
    </div>
  );
}
