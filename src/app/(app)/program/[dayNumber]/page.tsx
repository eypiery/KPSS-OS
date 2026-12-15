import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, CornerDownLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getProgramDayDetail } from "../data";
import { PHASE_LABELS, TASK_TYPE_LABELS } from "../labels";
import { RestDayButton } from "./rest-day-button";

const TASK_STATUS_LABEL: Record<string, string> = {
  tamamlandi: "Tamamlandı",
  bekliyor: "Bekliyor",
  devredildi: "Devredildi",
  iptal: "İptal",
};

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
    <div className="app-page flex flex-col gap-6">
      <nav aria-label="Sayfa yolu" className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link
          href="/program"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 font-medium text-foreground transition-colors hover:bg-[var(--app-hover)]"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Program
        </Link>
        <span aria-hidden="true">/</span>
        <span className="px-1 font-medium tabular-nums">Gün {day.dayNumber}</span>
      </nav>

      <header className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-6">
        <p className="app-eyebrow">Günlük plan detayı</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="app-page-heading tabular-nums">
            Gün {day.dayNumber} — {day.date}
          </h1>
          <Badge variant="outline">{PHASE_LABELS[day.phase] ?? day.phase}</Badge>
          {day.isBuffer && <Badge variant="outline">Buffer</Badge>}
          {day.isRestDay && <Badge variant="outline">Dinlenme günü</Badge>}
          {day.isExamDay && <Badge variant="outline">Deneme günü</Badge>}
          {day.editedAt && <Badge variant="outline">Düzenlendi</Badge>}
        </div>
      </header>

      {(day.editNote || day.note) && (
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--app-soft-line)] border-l-4 border-l-[var(--section-accent)] bg-[var(--app-surface)] px-4 py-3.5 text-sm text-muted-foreground">
          {day.editNote && (
            <p>
              <strong className="font-semibold text-foreground">Düzenleme notu:</strong> {day.editNote}
            </p>
          )}
          {day.note && (
            <p>
              <strong className="font-semibold text-foreground">Not:</strong> {day.note}
            </p>
          )}
        </div>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">Günün görevleri</h2>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {day.tasks.length} görev
          </span>
        </div>

        {day.tasks.length === 0 ? (
          <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-5 text-sm text-muted-foreground">
            Bu gün için görev yok{day.isBuffer ? " — buffer günü, devir/SR borcu bu güne emilir." : "."}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--app-soft-line)] overflow-hidden rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)]">
            {day.tasks.map((t) => {
              const isDone = t.status === "tamamlandi";
              return (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className={`font-medium ${isDone ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {t.title}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {TASK_TYPE_LABELS[t.type] ?? t.type}
                      {t.subjectName ? ` · ${t.subjectName}` : ""}
                      {t.topicName ? ` · ${t.topicName}` : ""}
                      {t.targetQuestions ? ` · ${t.targetQuestions} soru` : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {t.carriedFromTaskId && (
                      <Badge variant="outline">
                        <CornerDownLeft className="size-3" aria-hidden="true" />
                        Devir
                      </Badge>
                    )}
                    <Badge variant={isDone ? "default" : "outline"}>
                      {isDone ? <Check className="size-3" aria-hidden="true" /> : null}
                      {TASK_STATUS_LABEL[t.status] ?? t.status}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {!day.isRestDay && !day.isBuffer && day.phase !== "sinav" && (
        <section className="flex flex-col gap-2 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] sm:max-w-md">
          <h2 className="font-heading text-base font-semibold text-foreground">Dinlenme planı</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            Bugünü dinlenme günü ilan ettiğinde görevlerin programın akışına göre sonraki günlere dengelenir.
          </p>
          <div className="pt-1">
            <RestDayButton programDayId={day.id} />
          </div>
        </section>
      )}
    </div>
  );
}
