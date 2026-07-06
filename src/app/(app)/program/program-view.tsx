"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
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
  none: "bg-muted text-muted-foreground",
  partial: "bg-warning/30 text-foreground",
  full: "bg-success/40 text-foreground",
  special: "bg-secondary text-muted-foreground",
};

function DayCell({ day }: { day: ProgramDayOverview }) {
  const tier = completionTier(day);
  return (
    <Link
      href={`/program/${day.dayNumber}`}
      className={cn(
        "flex aspect-square flex-col items-center justify-center rounded-md text-[11px] font-medium transition-colors hover:ring-1 hover:ring-ring",
        TIER_CLASS[tier],
      )}
      title={`Gün ${day.dayNumber} — ${day.date}`}
    >
      <span className="tabular-nums">{day.dayNumber}</span>
      {day.isExamDay && <span className="text-[9px]">🎯</span>}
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
        return (
          <div key={phase}>
            <h3 className="mb-2 text-sm font-medium text-muted-foreground">
              {PHASE_LABELS[phase]} ({phaseDays.length} gün)
            </h3>
            <div className="grid grid-cols-10 gap-1.5 sm:grid-cols-14">
              {phaseDays.map((d) => (
                <DayCell key={d.id} day={d} />
              ))}
            </div>
          </div>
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
          <div key={phase}>
            <h3 className="mb-2 text-sm font-medium text-muted-foreground">{PHASE_LABELS[phase]}</h3>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {phaseDays.map((d) => (
                <Link
                  key={d.id}
                  href={`/program/${d.dayNumber}`}
                  className="flex items-center justify-between px-3 py-2 text-sm hover:bg-accent"
                >
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">Gün {d.dayNumber}</span>
                    <span className="tabular-nums">{d.date}</span>
                    {d.isBuffer && <Badge variant="outline">Buffer</Badge>}
                    {d.isRestDay && <Badge variant="outline">Dinlenme</Badge>}
                    {d.isExamDay && <Badge variant="outline">Deneme</Badge>}
                    {d.editedAt && <Badge variant="outline">Düzenlendi</Badge>}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {d.tasksCompleted}/{d.tasksTotal} görev
                  </span>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProgramView({ days }: { days: ProgramDayOverview[] }) {
  const [tab, setTab] = useState("takvim");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="takvim">Takvim</TabsTrigger>
        <TabsTrigger value="liste">Liste</TabsTrigger>
      </TabsList>
      <TabsContent value="takvim" className="pt-4">
        <CalendarView days={days} />
      </TabsContent>
      <TabsContent value="liste" className="pt-4">
        <ListView days={days} />
      </TabsContent>
    </Tabs>
  );
}
