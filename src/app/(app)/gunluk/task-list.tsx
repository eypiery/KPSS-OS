"use client";

import { useTransition } from "react";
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

  function toggle(task: TodayTask) {
    const nextStatus = task.status === "tamamlandi" ? "bekliyor" : "tamamlandi";
    startTransition(() => {
      mutation.mutate({ taskId: task.id, status: nextStatus });
    });
  }

  if (tasks.length === 0) {
    return <p className="text-sm text-muted-foreground">Bugün için planlı görev yok.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {tasks.map((task) => {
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
