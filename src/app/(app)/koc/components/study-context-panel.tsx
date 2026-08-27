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
    <div className="flex h-full flex-col overflow-y-auto bg-[var(--app-surface)]/40 p-4 space-y-5 text-left text-foreground">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--app-line)] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_15%,var(--app-surface))] text-[var(--section-accent)]">
            <Flame className="size-4" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold tracking-tight">Bugünkü Durumun</h2>
        </div>
        {streakDays > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-500 border border-amber-500/20">
            <Flame className="size-3 fill-amber-500" />
            <span className="tabular-nums">{streakDays} gün seri</span>
          </span>
        )}
      </div>

      {/* 1. Bugünkü Çalışma İstatistikleri */}
      <div className="space-y-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
          Günün Özeti
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
              <CheckCircle2 className="size-3.5 text-[var(--spectrum-emerald)]" />
              <span>Çözülen Soru</span>
            </div>
            <p className="mt-1 text-lg font-bold text-foreground tabular-nums">
              {todayQuestions} <span className="text-xs font-normal text-muted-foreground">soru</span>
            </p>
          </div>

          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
              <Clock className="size-3.5 text-[var(--spectrum-blue)]" />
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
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
          Odaklanman Gerekenler
        </span>
        <div className="grid grid-cols-2 gap-2">
          {/* Tekrar Kuyruğu */}
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
              <RotateCcw className="size-3.5 text-[var(--spectrum-cyan)]" />
              <span>Bekleyen Tekrar</span>
            </div>
            <p className="mt-1 text-base font-bold text-foreground tabular-nums">
              {dueReviewsCount} <span className="text-xs font-normal text-muted-foreground">madde</span>
            </p>
          </div>

          {/* Yanlış Defteri */}
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-3">
            <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
              <BookX className="size-3.5 text-[var(--spectrum-coral)]" />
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
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80 flex items-center gap-1.5">
              <AlertTriangle className="size-3 text-amber-500" />
              Öncelikli Konular
            </span>
          </div>
          <div className="space-y-1.5">
            {atRiskTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => onAskAboutTopic(topic.label)}
                className="group flex w-full items-center justify-between rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)] px-3 py-2 text-left text-xs transition-colors hover:border-[var(--section-accent)]/50 hover:bg-[var(--app-surface-selected)]"
                aria-label={`${topic.label} hakkında koça soru sor`}
              >
                <span className="truncate font-medium text-foreground/90 group-hover:text-foreground">
                  {topic.label}
                </span>
                <Sparkles className="size-3 shrink-0 text-[var(--section-accent)] opacity-0 transition-opacity group-hover:opacity-100 ml-1.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. Bugünkü Program Görevleri */}
      {todayTasks.length > 0 && (
        <div className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80 flex items-center gap-1.5">
            <ListTodo className="size-3 text-indigo-400" />
            Bugünkü Program
          </span>
          <div className="space-y-1.5">
            {todayTasks.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)] px-3 py-2 text-xs"
              >
                <span className="truncate text-foreground/90">{task.title}</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase shrink-0 ml-2",
                    task.status === "tamamlandi"
                      ? "bg-emerald-500/10 text-emerald-500"
                      : "bg-[var(--app-surface-subtle)] text-muted-foreground",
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
