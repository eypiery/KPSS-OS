import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getHaftalikRaporData } from "./data";

/** Sunum-katmanı yardımcısı — bölme-sıfıra korumalı yüzde (Dashboard'daki `ratio()` emsali). */
function ratio(actual: number, target: number): number | null {
  return target > 0 ? Math.round((100 * actual) / target) : null;
}

/** Bölüm 6.12 — Haftalık rapor: türetilmiş RSC sayfası. */
export default async function HaftalikRaporPage({
  params,
}: {
  params: Promise<{ isoHafta: string }>;
}) {
  const { isoHafta } = await params;
  const data = await getHaftalikRaporData(isoHafta);

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-7">
        <Link
          href="/analiz/rapor"
          className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-2 w-fit min-h-10 gap-1.5 text-muted-foreground`}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Raporlar
        </Link>
        <div>
          <p className="app-eyebrow">Haftalık kapanış raporu</p>
          <h1 className="app-page-heading mt-2 tabular-nums">Haftalık Rapor · {isoHafta}</h1>
          <p className="mt-2 text-sm text-muted-foreground tabular-nums">
            {data.startDate} – {data.endDate}
          </p>
        </div>
      </header>

      <section aria-label="Hafta KPI özeti">
        {!data.kpis ? (
          <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-5">
            <p className="text-sm text-muted-foreground">Bu hafta için KPI verisi yok.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Görev tamamlama</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.kpis.tasksCompleted, data.kpis.tasksTotal) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Soru hedefi</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.kpis.questionsActual, data.kpis.questionsTarget) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Tekrar tamamlama</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.kpis.reviewsDone, data.kpis.reviewsDue) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Devir oranı</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.kpis.tasksCarried, data.kpis.tasksTotal) ?? "—"}%
              </strong>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Ders Bazlı İlerleme</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.subjectProgress.every((s) => s.questionCount === 0) ? (
              <p className="text-sm text-muted-foreground">Bu hafta çalışma kaydı yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)] text-sm">
                {data.subjectProgress.map((s) => (
                  <li key={s.subjectId} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="font-medium text-foreground">{s.subjectName}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <strong className="text-foreground">{s.questionCount}</strong> soru
                      {s.accuracyPct !== null ? ` · %${s.accuracyPct.toFixed(0)} doğruluk` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Yanlış Defteri Hareketi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3.5">
              <span className="block text-xs text-muted-foreground">Bu hafta açılan</span>
              <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
                {data.wrongOpened}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3.5">
              <span className="block text-xs text-muted-foreground">Bu hafta çözülen</span>
              <strong className="mt-1 block text-2xl font-semibold text-[var(--success)] tabular-nums">
                {data.wrongResolved}
              </strong>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>En İyi 3 Konu</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.bestTopics.length === 0 ? (
              <p className="text-sm text-muted-foreground">Konu verisi yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)] text-sm">
                {data.bestTopics.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0 break-words">
                      <span className="text-xs text-muted-foreground">{t.subjectName} · </span>
                      <span className="font-medium text-foreground">{t.name}</span>
                    </span>
                    <Badge variant="outline" className="shrink-0 tabular-nums text-[var(--success)]">
                      {t.masteryScore}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>En Kötü 3 Konu</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.worstTopics.length === 0 ? (
              <p className="text-sm text-muted-foreground">Konu verisi yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)] text-sm">
                {data.worstTopics.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0 break-words">
                      <span className="text-xs text-muted-foreground">{t.subjectName} · </span>
                      <span className="font-medium text-foreground">{t.name}</span>
                    </span>
                    <Badge variant="outline" className="shrink-0 tabular-nums text-[var(--danger)]">
                      {t.masteryScore}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Gelecek Haftanın Program Önizlemesi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.nextWeekTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Gelecek hafta için planlı görev yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)] text-sm">
                {data.nextWeekTasks.map((t) => (
                  <li key={t.id} className="flex items-baseline gap-3 py-2">
                    <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                      {t.date}
                    </span>
                    <span className="min-w-0 break-words text-foreground">{t.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Odak Önerileri</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.focusInsights.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bu hafta üretilmiş içgörü yok.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {data.focusInsights.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center gap-2.5 rounded-lg bg-[var(--app-surface-subtle)] px-3 py-2 text-sm"
                  >
                    <Badge variant="outline" className="shrink-0">
                      {i.severity}
                    </Badge>
                    <span className="min-w-0 break-words text-foreground">{i.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
