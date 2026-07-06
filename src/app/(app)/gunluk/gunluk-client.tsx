"use client";

import { useState } from "react";
import type { StudySessionSummary } from "@/actions/study-sessions";
import { DailyGoalBars } from "./daily-goal-bars";
import type { GunlukData } from "./data";
import { QuickLogForm } from "./quick-log-form";
import { TaskList } from "./task-list";

/**
 * Bölüm 6.2/15.2/20 — Günlük Çalışma orkestratörü. Quick Log kaydı sonrası
 * "Optimistic: günlük hedef + görev ilerleme çubuğu anında güncellenir"
 * (Bölüm 20) burada, sunucudan dönen gerçek özet ile paylaşılan state
 * (tasks/dailyGoals) anında güncellenerek sağlanır — tam sayfa yeniden
 * sorgusu beklenmez.
 */
export function GunlukClient({ initialData }: { initialData: GunlukData }) {
  const [tasks, setTasks] = useState(initialData.tasks);
  const [dailyGoals, setDailyGoals] = useState(initialData.dailyGoals);

  const firstPendingTask = tasks.find(
    (t) => t.type === "soru_cozumu" && t.status === "bekliyor" && t.subjectId,
  );

  function handleLogged(summary: StudySessionSummary) {
    setDailyGoals((prev) =>
      prev.map((g) =>
        g.subjectId === summary.subjectId ? { ...g, actual: g.actual + summary.questionCount } : g,
      ),
    );

    if (summary.taskId) {
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== summary.taskId) return t;
          const completedQuestions = t.completedQuestions + summary.questionCount;
          const status =
            t.targetQuestions !== null && completedQuestions >= t.targetQuestions
              ? "tamamlandi"
              : t.status;
          return { ...t, completedQuestions, status };
        }),
      );
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-[1fr_1.2fr_1fr]">
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">
          {initialData.day ? `Bugünün Görevleri — Gün ${initialData.day.dayNumber}` : "Bugünün Görevleri"}
        </h2>
        {initialData.day ? (
          <TaskList tasks={tasks} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Bugün için programda tanımlı bir gün yok. Soru girişi yine de yapılabilir.
          </p>
        )}
      </div>

      <QuickLogForm
        subjects={initialData.subjects}
        topics={initialData.topics}
        defaultSubjectId={firstPendingTask?.subjectId ?? initialData.subjects[0]?.id ?? null}
        defaultTaskId={firstPendingTask?.id ?? null}
        onLogged={handleLogged}
      />

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Günlük Hedef</h2>
        <DailyGoalBars goals={dailyGoals} />
        <h2 className="mt-4 text-sm font-medium text-muted-foreground">Bugünün Tekrarları</h2>
        <p className="text-sm text-muted-foreground">Tam ekran tekrar akışı S2&apos;de eklenecek.</p>
      </div>
    </div>
  );
}
