"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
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
    <div className="app-page">
      <header className="mb-8 flex flex-col gap-4 border-b border-[var(--app-line)] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="app-eyebrow">Günlük yürütme</p>
          <h1 className="app-page-heading mt-3">Bugünü kayda değil, ilerlemeye çevir.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Görevi seç, çalışmayı kaydet ve günün hedefini tek akışta kapat.</p>
        </div>
        <div className="text-right"><strong className="text-3xl font-semibold tabular-nums">{tasks.filter((task) => task.status === "tamamlandi").length}/{tasks.length}</strong><div className="mt-1 text-[10px] font-semibold text-muted-foreground uppercase">Görev tamamlandı</div></div>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr_1.2fr_0.9fr]">
      <section className="flex flex-col gap-3 border-t-2 border-[var(--spectrum-amber)] bg-[color-mix(in_srgb,var(--app-surface)_94%,transparent)] p-5 shadow-[var(--app-shadow)]">
        <h2 className="text-sm font-medium text-muted-foreground">
          {initialData.day ? `Bugünün Görevleri — Gün ${initialData.day.dayNumber}` : "Bugünün Görevleri"}
        </h2>
        {initialData.day ? (
          <TaskList tasks={tasks} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {initialData.programStartInfo
              ? `Programınız ${initialData.programStartInfo.startsInDays} gün sonra (${initialData.programStartInfo.startDate}) başlıyor. O zamana kadar buradan soru girişi yapabilirsiniz.`
              : "Bugün için programda tanımlı bir gün yok. Soru girişi yine de yapılabilir."}
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl bg-[var(--app-surface)] shadow-[var(--app-shadow-deep)] ring-1 ring-[color-mix(in_srgb,var(--spectrum-amber)_20%,var(--app-line))]">
        <QuickLogForm
          subjects={initialData.subjects}
          topics={initialData.topics}
          defaultSubjectId={firstPendingTask?.subjectId ?? initialData.subjects[0]?.id ?? null}
          defaultTaskId={firstPendingTask?.id ?? null}
          onLogged={handleLogged}
        />
      </section>

      <section className="flex flex-col gap-3 border-t-2 border-[var(--spectrum-coral)] bg-[color-mix(in_srgb,var(--app-surface)_94%,transparent)] p-5 shadow-[var(--app-shadow)]">
        <h2 className="text-sm font-medium text-muted-foreground">Günlük Hedef</h2>
        <DailyGoalBars goals={dailyGoals} />

        <div className="mt-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Bugünün Tekrarları</h2>
          {initialData.srTotalDue > 0 && (
            <Link href="/tekrarlar" className="text-xs text-primary underline">
              Tümünü Gör ({initialData.srTotalDue})
            </Link>
          )}
        </div>
        {initialData.srPreview.length === 0 ? (
          <p className="text-sm text-muted-foreground">Bugün için vadesi gelen tekrar yok.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {initialData.srPreview.map((item) => (
              <li key={item.id} className="truncate border-b border-[var(--app-soft-line)] px-1 py-2 text-sm">
                {item.label}
              </li>
            ))}
          </ul>
        )}
        {initialData.srPreview.length > 0 && (
          <Link href="/tekrarlar" className="w-fit">
            <Button type="button" size="sm">
              Tekrarı Başlat
            </Button>
          </Link>
        )}
      </section>
      </div>
    </div>
  );
}
