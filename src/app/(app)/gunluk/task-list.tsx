"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useMutation } from "@tanstack/react-query";
import { CornerDownLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { setTaskStatus } from "@/actions/tasks";
import type { TodayTask } from "./data";

const TASK_TYPE_LABELS: Record<string, string> = {
  konu_calisma: "Konu Çalışma",
  soru_cozumu: "Soru Çözümü",
  tekrar: "Tekrar",
  deneme: "Deneme",
  deneme_analizi: "Deneme Analizi",
  yanlis_analizi: "Yanlış Analizi",
};

export function TaskList({ tasks }: { tasks: TodayTask[] }) {
  const mutation = useMutation({ mutationFn: setTaskStatus });
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Checkbox önceden doğrudan sunucudan gelen `task.status`'a bağlıydı —
  // tıklama, `revalidatePath` sonrası RSC yeniden render olana kadar (tam bir
  // ağ round-trip'i) görsel olarak hiç değişmiyordu ("anında" hissinin tam
  // tersi). `useOptimistic`, transition içindeki tıklamayı anında yansıtır;
  // action başarılı olduğunda Next.js otomatik router-refresh ile gelen taze
  // `tasks` prop'u bu optimistic değeri sorunsuzca devralır, başarısız
  // olduğunda ise transition bitince taban duruma (değişmemiş) geri döner.
  const [optimisticTasks, setOptimisticStatus] = useOptimistic(
    tasks,
    (state, { taskId, status }: { taskId: string; status: TodayTask["status"] }) =>
      state.map((t) => (t.id === taskId ? { ...t, status } : t)),
  );

  function toggle(task: TodayTask) {
    const nextStatus = task.status === "tamamlandi" ? "bekliyor" : "tamamlandi";
    setError(null);
    startTransition(async () => {
      setOptimisticStatus({ taskId: task.id, status: nextStatus });
      const result = await mutation.mutateAsync({ taskId: task.id, status: nextStatus });
      if (!result.ok) setError(result.error);
    });
  }

  if (tasks.length === 0) {
    return <p className="text-sm leading-6 text-muted-foreground">Bugün için planlı görev yok.</p>;
  }

  return (
    <div className="flex flex-col gap-2.5">
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      {optimisticTasks.map((task) => {
        const isDone = task.status === "tamamlandi";
        const isSoruCozumu = task.type === "soru_cozumu" && task.targetQuestions !== null;
        return (
          <div
            key={task.id}
            className={`flex flex-col gap-2 rounded-xl border p-3 transition-colors ${
              isDone
                ? "border-[color-mix(in_srgb,var(--success)_35%,var(--app-line))] bg-[color-mix(in_srgb,var(--success)_8%,var(--app-surface))]"
                : "border-[var(--app-soft-line)] bg-[var(--app-surface-strong)]"
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={isDone}
                onChange={() => toggle(task)}
                aria-label={`${task.title} tamamlandı`}
                className="mt-0.5 size-6 shrink-0 cursor-pointer rounded accent-primary"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={
                    isDone
                      ? "text-sm font-medium text-muted-foreground line-through"
                      : "text-sm font-medium text-foreground"
                  }
                >
                  {task.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {TASK_TYPE_LABELS[task.type] ?? task.type}
                  {task.subjectName ? ` · ${task.subjectName}` : ""}
                </span>
              </div>
              {task.carriedFromTaskId && (
                <Badge variant="outline" className="shrink-0">
                  <CornerDownLeft className="size-3" aria-hidden="true" />
                  Devir
                </Badge>
              )}
            </div>
            {isSoruCozumu && (
              <div className="flex items-center gap-2.5 pl-9">
                <Progress
                  value={Math.min(100, (task.completedQuestions / (task.targetQuestions ?? 1)) * 100)}
                  aria-label={`${task.title} soru ilerlemesi`}
                  className="h-1.5"
                />
                <span className="whitespace-nowrap text-xs font-medium text-muted-foreground tabular-nums">
                  {task.completedQuestions}/{task.targetQuestions}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
