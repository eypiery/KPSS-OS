"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarDays, Check, Coffee, ListFilter, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { ProgramDayOverview } from "./data";
import { PHASE_LABELS } from "./labels";

function completionTier(day: ProgramDayOverview): "none" | "partial" | "full" | "special" {
  if (day.isBuffer || day.isRestDay || day.phase === "sinav") return "special";
  if (day.tasksTotal === 0) return "none";
  if (day.tasksCompleted >= day.tasksTotal) return "full";
  if (day.tasksCompleted > 0) return "partial";
  return "none";
}

const TIER_CLASS: Record<ReturnType<typeof completionTier>, string> = {
  none: "border border-[var(--app-line)] bg-[var(--app-surface)] text-foreground hover:bg-[var(--app-hover)]",
  partial:
    "border border-[color-mix(in_srgb,var(--warning)_45%,var(--app-line))] bg-[color-mix(in_srgb,var(--warning)_16%,var(--app-surface))] text-foreground hover:bg-[color-mix(in_srgb,var(--warning)_24%,var(--app-surface))]",
  full: "border border-[color-mix(in_srgb,var(--success)_45%,var(--app-line))] bg-[color-mix(in_srgb,var(--success)_18%,var(--app-surface))] text-foreground hover:bg-[color-mix(in_srgb,var(--success)_26%,var(--app-surface))]",
  special:
    "border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
};

const TIER_LABEL: Record<ReturnType<typeof completionTier>, string> = {
  none: "Planlı",
  partial: "Kısmi",
  full: "Tamamlandı",
  special: "Özel gün",
};

function DayCell({ day }: { day: ProgramDayOverview }) {
  const tier = completionTier(day);
  const specialNote = day.isExamDay
    ? "Deneme günü"
    : day.isRestDay
      ? "Dinlenme günü"
      : day.isBuffer
        ? "Buffer günü"
        : TIER_LABEL[tier];

  return (
    <Link
      href={`/program/${day.dayNumber}`}
      className={cn(
        "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        TIER_CLASS[tier],
      )}
      title={`Gün ${day.dayNumber} — ${day.date} (${specialNote})`}
      aria-label={`Gün ${day.dayNumber}, ${day.date}, ${specialNote}, ${day.tasksCompleted}/${day.tasksTotal} görev`}
    >
      <span className="font-semibold tabular-nums">{day.dayNumber}</span>
      {day.isExamDay ? (
        <Target className="size-3 text-[var(--section-accent)]" aria-hidden="true" />
      ) : day.isRestDay ? (
        <Coffee className="size-3 text-muted-foreground" aria-hidden="true" />
      ) : tier === "full" ? (
        <Check className="size-3 text-success" aria-hidden="true" />
      ) : (
        <span className="text-[10px] leading-none text-muted-foreground tabular-nums">
          {day.tasksCompleted}/{day.tasksTotal}
        </span>
      )}
    </Link>
  );
}

function CalendarView({ days }: { days: ProgramDayOverview[] }) {
  const phases = ["temel", "gelisim", "deneme", "taper", "sinav"];
  return (
    <div className="flex flex-col gap-6">
      {phases.map((phase) => {
        const phaseDays = days.filter((d) => d.phase === phase);
        if (phaseDays.length === 0) return null;
        const completedPhaseDays = phaseDays.filter((d) => completionTier(d) === "full").length;

        return (
          <section
            key={phase}
            className="flex flex-col gap-3 rounded-xl bg-[var(--app-surface)] p-4 ring-1 ring-[var(--app-soft-line)] sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--app-soft-line)] pb-3">
              <h2 className="font-heading text-base font-semibold text-foreground">
                {PHASE_LABELS[phase] ?? phase}
              </h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {completedPhaseDays}/{phaseDays.length} gün tamamlandı
              </span>
            </div>
            <div className="grid grid-cols-7 gap-2 sm:grid-cols-10 lg:grid-cols-14">
              {phaseDays.map((d) => (
                <DayCell key={d.id} day={d} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ListView({ days }: { days: ProgramDayOverview[] }) {
  const phases = ["temel", "gelisim", "deneme", "taper", "sinav"];
  return (
    <div className="flex flex-col gap-6">
      {phases.map((phase) => {
        const phaseDays = days.filter((d) => d.phase === phase);
        if (phaseDays.length === 0) return null;
        return (
          <section key={phase} className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-heading text-base font-semibold text-foreground">
                {PHASE_LABELS[phase] ?? phase}
              </h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {phaseDays.length} gün
              </span>
            </div>
            <div className="flex flex-col divide-y divide-[var(--app-soft-line)] overflow-hidden rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)]">
              {phaseDays.map((d) => {
                const tier = completionTier(d);
                return (
                  <Link
                    key={d.id}
                    href={`/program/${d.dayNumber}`}
                    className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm transition-colors hover:bg-[var(--app-hover)]"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground tabular-nums">Gün {d.dayNumber}</span>
                      <span className="text-muted-foreground tabular-nums">{d.date}</span>
                      {d.isBuffer && <Badge variant="outline">Buffer</Badge>}
                      {d.isRestDay && <Badge variant="outline">Dinlenme</Badge>}
                      {d.isExamDay && <Badge variant="outline">Deneme</Badge>}
                      {d.editedAt && <Badge variant="outline">Düzenlendi</Badge>}
                    </span>
                    <span className="flex items-center gap-2 text-xs font-medium tabular-nums">
                      {tier === "full" ? (
                        <span className="inline-flex items-center gap-1 text-success">
                          <Check className="size-3.5" aria-hidden="true" />
                          {d.tasksCompleted}/{d.tasksTotal} görev
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          {d.tasksCompleted}/{d.tasksTotal} görev
                        </span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function ProgramView({ days }: { days: ProgramDayOverview[] }) {
  const [tab, setTab] = useState("takvim");
  const totalTasks = days.reduce((sum, d) => sum + d.tasksTotal, 0);
  const completedTasks = days.reduce((sum, d) => sum + d.tasksCompleted, 0);
  const completedDays = days.filter((d) => completionTier(d) === "full").length;
  const restOrBufferDays = days.filter((d) => d.isRestDay || d.isBuffer).length;
  const overallProgress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Program özeti"
        className="grid grid-cols-1 gap-4 rounded-xl bg-[var(--app-surface)] p-4 ring-1 ring-[var(--app-soft-line)] sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
      >
        <div className="grid grid-cols-3 gap-3 sm:gap-5">
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Toplam rota</span>
            <strong className="mt-1 block font-heading text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
              {days.length} gün
            </strong>
          </div>
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Tamamlanan gün</span>
            <strong className="mt-1 block font-heading text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
              {completedDays}
            </strong>
          </div>
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Dinlenme / Buffer</span>
            <strong className="mt-1 block font-heading text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
              {restOrBufferDays}
            </strong>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5 border-t border-[var(--app-soft-line)] pt-3 lg:w-72 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-muted-foreground">Genel görev ilerlemesi</span>
            <span className="text-foreground tabular-nums">
              {completedTasks}/{totalTasks} ({overallProgress}%)
            </span>
          </div>
          <Progress value={overallProgress} aria-label="Genel program görev ilerlemesi" className="h-2" />
        </div>
      </section>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="takvim" className="min-h-10 px-4">
              <CalendarDays className="size-4" aria-hidden="true" />
              Takvim
            </TabsTrigger>
            <TabsTrigger value="liste" className="min-h-10 px-4">
              <ListFilter className="size-4" aria-hidden="true" />
              Liste
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex size-3.5 items-center justify-center rounded border border-[color-mix(in_srgb,var(--success)_45%,var(--app-line))] bg-[color-mix(in_srgb,var(--success)_18%,var(--app-surface))]" aria-hidden="true" />
              Tamamlandı
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex size-3.5 items-center justify-center rounded border border-[color-mix(in_srgb,var(--warning)_45%,var(--app-line))] bg-[color-mix(in_srgb,var(--warning)_16%,var(--app-surface))]" aria-hidden="true" />
              Kısmi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex size-3.5 items-center justify-center rounded border border-[var(--app-line)] bg-[var(--app-surface)]" aria-hidden="true" />
              Planlı
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex size-3.5 items-center justify-center rounded border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)]" aria-hidden="true" />
              Dinlenme / Buffer
            </span>
          </div>
        </div>

        <TabsContent value="takvim" className="pt-4">
          <CalendarView days={days} />
        </TabsContent>
        <TabsContent value="liste" className="pt-4">
          <ListView days={days} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
