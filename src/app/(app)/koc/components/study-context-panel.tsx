"use client";

import {
  Flame,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  BookX,
  ListTodo,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { KocStudyContext } from "../data";

type StudyContextPanelProps = {
  studyContext: KocStudyContext | null;
  onAskAboutTopic: (topicLabel: string) => void;
};

export function StudyContextPanel({
  studyContext,
  onAskAboutTopic,
}: StudyContextPanelProps) {
  if (!studyContext) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-muted-foreground">
        <p className="text-xs">Çalışma verileri yüklenemedi.</p>
      </div>
    );
  }

  const {
    todayQuestions,
    todayStudyMinutes,
    streakDays,
    dueReviewsCount,
    unresolvedMistakesCount,
    atRiskTopics,
    todayTasks,
  } = studyContext;

  return (
    <div className="flex h-full flex-col space-y-5 overflow-y-auto bg-[var(--app-surface-strong)] p-4 text-left text-foreground">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--app-line)] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface)] text-[var(--section-accent)]">
            <Flame className="size-4" aria-hidden="true" />
          </div>
          <h2 className="font-heading text-sm font-semibold tracking-tight">Bugünkü Durumun</h2>
        </div>
        {streakDays > 0 && (
          <span className="flex items-center gap-1 rounded-full border border-[var(--app-line)] bg-[var(--app-surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--warning)]">
            <Flame className="size-3" aria-hidden="true" />
            <span className="tabular-nums">{streakDays} gün seri</span>
          </span>
        )}
      </div>

      {/* 1. Bugünkü Çalışma İstatistikleri */}
      <div className="space-y-2">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground">
          Günün Özeti
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2 className="size-3.5 text-[var(--success)]" aria-hidden="true" />
              <span>Çözülen Soru</span>
            </div>
            <p className="mt-1 text-lg font-bold text-foreground tabular-nums">
              {todayQuestions} <span className="text-xs font-normal text-muted-foreground">soru</span>
            </p>
          </div>

          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="size-3.5 text-[var(--info)]" aria-hidden="true" />
              <span>Çalışma Süresi</span>
            </div>
            <p className="mt-1 text-lg font-bold text-foreground tabular-nums">
              {todayStudyMinutes} <span className="text-xs font-normal text-muted-foreground">dk</span>
            </p>
          </div>
        </div>
      </div>

      {/* 2. Odaklanman Gerekenler / Kuyruklar */}
      <div className="space-y-2">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground">
          Odaklanman Gerekenler
        </span>
        <div className="grid grid-cols-2 gap-2">
          {/* Tekrar Kuyruğu */}
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <RotateCcw className="size-3.5 text-[var(--spectrum-cyan)]" aria-hidden="true" />
              <span>Bekleyen Tekrar</span>
            </div>
            <p className="mt-1 text-base font-bold text-foreground tabular-nums">
              {dueReviewsCount} <span className="text-xs font-normal text-muted-foreground">madde</span>
            </p>
          </div>

          {/* Yanlış Defteri */}
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <BookX className="size-3.5 text-[var(--danger)]" aria-hidden="true" />
              <span>Açık Yanlış</span>
            </div>
            <p className="mt-1 text-base font-bold text-foreground tabular-nums">
              {unresolvedMistakesCount} <span className="text-xs font-normal text-muted-foreground">soru</span>
            </p>
          </div>
        </div>
      </div>

      {/* 3. Kritik Eksik / Riskli Konular */}
      {atRiskTopics.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground">
              <AlertTriangle className="size-3.5 text-[var(--warning)]" aria-hidden="true" />
              Öncelikli Konular
            </span>
          </div>
          <div className="space-y-1.5">
            {atRiskTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => onAskAboutTopic(topic.label)}
                className="group flex min-h-11 w-full items-center justify-between rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)] px-3 py-2 text-left text-xs transition-colors hover:border-[var(--section-accent)] hover:bg-[var(--app-surface-selected)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                aria-label={`${topic.label} hakkında koça soru sor`}
              >
                <span className="truncate font-medium text-foreground">
                  {topic.label}
                </span>
                <Sparkles className="ml-1.5 size-3.5 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. Bugünkü Program Görevleri */}
      {todayTasks.length > 0 && (
        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground">
            <ListTodo className="size-3.5 text-[var(--spectrum-indigo)]" aria-hidden="true" />
            Bugünkü Program
          </span>
          <div className="space-y-1.5">
            {todayTasks.map((task) => (
              <div
                key={task.id}
                className="flex min-h-10 items-center justify-between rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)] px-3 py-2 text-xs"
              >
                <span className="truncate text-foreground">{task.title}</span>
                <span
                  className={cn(
                    "ml-2 shrink-0 rounded border px-1.5 py-0.5 text-xs font-semibold",
                    task.status === "tamamlandi"
                      ? "border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-[var(--success)]"
                      : "border-transparent bg-[var(--app-surface-subtle)] text-muted-foreground",
                  )}
                >
                  {task.status === "tamamlandi" ? "Tamam" : "Bekliyor"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
