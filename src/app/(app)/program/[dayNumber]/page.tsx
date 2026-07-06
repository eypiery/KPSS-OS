import { notFound } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getProgramDayDetail } from "../data";
import { PHASE_LABELS, TASK_TYPE_LABELS } from "../labels";
import { RestDayButton } from "./rest-day-button";

export default async function ProgramDayPage({
  params,
}: {
  params: Promise<{ dayNumber: string }>;
}) {
  const { dayNumber } = await params;
  const dayNumberInt = Number(dayNumber);
  if (!Number.isInteger(dayNumberInt)) notFound();

  const day = await getProgramDayDetail(dayNumberInt);
  if (!day) notFound();

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/program" className="hover:underline">
          Program
        </Link>
        <span>/</span>
        <span>Gün {day.dayNumber}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tabular-nums">
          Gün {day.dayNumber} — {day.date}
        </h1>
        <Badge variant="outline">{PHASE_LABELS[day.phase] ?? day.phase}</Badge>
        {day.isBuffer && <Badge variant="outline">Buffer</Badge>}
        {day.isRestDay && <Badge variant="outline">Dinlenme günü</Badge>}
        {day.isExamDay && <Badge variant="outline">Deneme günü</Badge>}
        {day.editedAt && <Badge variant="outline">Düzenlendi</Badge>}
      </div>

      {day.editNote && (
        <p className="text-sm text-muted-foreground">Düzenleme notu: {day.editNote}</p>
      )}
      {day.note && <p className="text-sm text-muted-foreground">Not: {day.note}</p>}

      {day.tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Bu gün için görev yok{day.isBuffer ? " — buffer günü, devir/SR borcu bu güne emilir." : "."}
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {day.tasks.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">{t.title}</span>
                <span className="text-xs text-muted-foreground">
                  {TASK_TYPE_LABELS[t.type] ?? t.type}
                  {t.subjectName ? ` · ${t.subjectName}` : ""}
                  {t.targetQuestions ? ` · ${t.targetQuestions} soru` : ""}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {t.carriedFromTaskId && <Badge variant="outline">↩ Devir</Badge>}
                <Badge variant={t.status === "tamamlandi" ? "default" : "outline"}>
                  {t.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      )}

      {!day.isRestDay && !day.isBuffer && day.phase !== "sinav" && (
        <div className="max-w-xs pt-2">
          <RestDayButton programDayId={day.id} />
        </div>
      )}
    </div>
  );
}
