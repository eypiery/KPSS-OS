"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useMutation } from "@tanstack/react-query";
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
    return <p className="text-sm text-muted-foreground">Bugün için planlı görev yok.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {optimisticTasks.map((task) => {
        const isDone = task.status === "tamamlandi";
        const isSoruCozumu = task.type === "soru_cozumu" && task.targetQuestions !== null;
        return (
          <div key={task.id} className="flex flex-col gap-1.5 rounded-md border border-border p-2.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isDone}
                onChange={() => toggle(task)}
                aria-label={`${task.title} tamamlandı`}
                className="size-5 shrink-0 accent-primary"
              />
              <div className="flex flex-1 flex-col">
                <span className={isDone ? "text-sm text-muted-foreground line-through" : "text-sm"}>
                  {task.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {TASK_TYPE_LABELS[task.type] ?? task.type}
                  {task.subjectName ? ` · ${task.subjectName}` : ""}
                </span>
              </div>
              {task.carriedFromTaskId && <Badge variant="outline">↩ Devir</Badge>}
            </div>
            {isSoruCozumu && (
              <div className="flex items-center gap-2 pl-7">
                <Progress
                  value={Math.min(100, (task.completedQuestions / (task.targetQuestions ?? 1)) * 100)}
                  className="h-1.5"
                />
                <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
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
