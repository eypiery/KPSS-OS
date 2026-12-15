"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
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
  const completedTasksCount = tasks.filter((task) => task.status === "tamamlandi").length;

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
    <div className="app-page flex flex-col gap-6">
      <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="app-eyebrow">Günlük yürütme</p>
          <h1 className="app-page-heading mt-2.5">Bugünü kayda değil, ilerlemeye çevir.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            Görevi seç, çalışmayı kaydet ve günün hedefini tek akışta kapat.
          </p>
        </div>
        <div className="flex items-center gap-3 self-start rounded-xl bg-[var(--app-surface)] px-4 py-3 ring-1 ring-[var(--app-soft-line)] sm:self-auto">
          <CheckCircle2 className="size-5 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
          <div>
            <strong className="block font-heading text-2xl font-semibold text-foreground tabular-nums">
              {completedTasksCount}/{tasks.length}
            </strong>
            <span className="block text-xs font-medium text-muted-foreground">Görev tamamlandı</span>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr_1.25fr_0.85fr] xl:items-start">
        <section className="flex flex-col gap-3 rounded-xl border border-[var(--app-soft-line)] border-t-2 border-t-[var(--spectrum-amber)] bg-[var(--app-surface)] p-5 shadow-[var(--app-shadow)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-base font-semibold text-foreground">
              {initialData.day ? `Bugünün Görevleri — Gün ${initialData.day.dayNumber}` : "Bugünün Görevleri"}
            </h2>
            {tasks.length > 0 ? (
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {completedTasksCount}/{tasks.length}
              </span>
            ) : null}
          </div>
          {initialData.day ? (
            <TaskList tasks={tasks} />
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">
              {initialData.programStartInfo
                ? `Programınız ${initialData.programStartInfo.startsInDays} gün sonra (${initialData.programStartInfo.startDate}) başlıyor. O zamana kadar buradan soru girişi yapabilirsiniz.`
                : "Bugün için programda tanımlı bir gün yok. Soru girişi yine de yapılabilir."}
            </p>
          )}
        </section>

        <section className="overflow-hidden rounded-xl border border-[var(--app-line)] border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)] shadow-[var(--app-shadow-deep)]">
          <QuickLogForm
            subjects={initialData.subjects}
            topics={initialData.topics}
            defaultSubjectId={firstPendingTask?.subjectId ?? initialData.subjects[0]?.id ?? null}
            defaultTaskId={firstPendingTask?.id ?? null}
            onLogged={handleLogged}
          />
        </section>

        <section className="flex flex-col gap-5 rounded-xl border border-[var(--app-soft-line)] border-t-2 border-t-[var(--spectrum-coral)] bg-[var(--app-surface)] p-5 shadow-[var(--app-shadow)]">
          <div className="flex flex-col gap-3">
            <h2 className="font-heading text-base font-semibold text-foreground">Günlük Hedef</h2>
            <DailyGoalBars goals={dailyGoals} />
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--app-soft-line)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className="size-4 text-[var(--spectrum-cyan)]" aria-hidden="true" />
                <h2 className="font-heading text-base font-semibold text-foreground">Bugünün Tekrarları</h2>
              </div>
              {initialData.srTotalDue > 0 && (
                <Link
                  href="/tekrarlar"
                  className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-semibold text-primary underline underline-offset-4 transition-colors hover:bg-[var(--app-hover)] tabular-nums"
                >
                  Tümünü Gör ({initialData.srTotalDue})
                </Link>
              )}
            </div>
            {initialData.srPreview.length === 0 ? (
              <p className="text-sm leading-6 text-muted-foreground">Bugün için vadesi gelen tekrar yok.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-[var(--app-soft-line)] rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)]">
                {initialData.srPreview.map((item) => (
                  <li key={item.id} className="truncate px-3 py-2.5 text-sm text-foreground">
                    {item.label}
                  </li>
                ))}
              </ul>
            )}
            {initialData.srPreview.length > 0 && (
              <Link
                href="/tekrarlar"
                className={buttonVariants({ size: "default", className: "min-h-11 w-full sm:w-fit" })}
              >
                Tekrarı Başlat
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
