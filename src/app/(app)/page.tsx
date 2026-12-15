import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, ClipboardList, Flame, Gauge, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { AktifIcgoruSeridi } from "@/components/dashboard/aktif-icgoru-seridi";
import { DisiplinHalkasi } from "@/components/dashboard/disiplin-halkasi";
import { cn } from "@/lib/utils";
import {
  getActiveInsight,
  getDashboardCore,
  getExamTrend,
  getProgramStartInfo,
  getReviewQueueCount,
} from "./dashboard-data";

function ratio(actual: number, target: number): number | null {
  return target > 0 ? Math.round((actual / target) * 100) : null;
}

function taskTypeLabel(type: string): string {
  return {
    konu: "Konu çalışması",
    konu_calisma: "Konu çalışması",
    soru_cozumu: "Soru çözümü",
    tekrar: "Tekrar",
    deneme: "Deneme",
    deneme_analizi: "Deneme analizi",
    yanlis_analizi: "Yanlış analizi",
  }[type] ?? type.replaceAll("_", " ");
}

function StageSkeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton min-h-40 rounded-xl border border-[var(--app-soft-line)]", className)} />;
}

async function InsightSection() {
  const insight = await getActiveInsight();
  return insight ? <AktifIcgoruSeridi insight={insight} /> : null;
}

async function HomeHeader() {
  const [core, programStartInfo] = await Promise.all([getDashboardCore(), getProgramStartInfo()]);
  const completedCount = core.todayTasks.filter((task) => task.status === "tamamlandi").length;
  const totalCount = core.todayTasks.length;
  const progress = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <section className="grid grid-cols-1 gap-6 border-b border-[var(--app-line)] pb-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)] lg:items-end">
      <div className="min-w-0">
        <p className="app-eyebrow">Bugün</p>
        <h1 className="app-page-heading mt-2.5">Çalışma alanın hazır.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Plan, tekrar ve performans sinyallerini aynı yerde gör. Önce bugünkü işi netleştir, sonra ayrıntıya gir.
        </p>
        {!totalCount ? (
          <p className="mt-4 rounded-xl border border-[var(--app-soft-line)] border-l-2 border-l-[var(--section-accent)] bg-[var(--app-surface)] px-4 py-3 text-sm leading-6 text-muted-foreground">
            {programStartInfo
              ? `Program ${programStartInfo.startsInDays} gün sonra başlıyor. Bu arada serbest çalışma kaydı oluşturabilirsin.`
              : "Bugün için planlı görev görünmüyor. Programı kontrol edebilir veya serbest çalışma girebilirsin."}
          </p>
        ) : null}
      </div>

      <div
        className="flex flex-col gap-4 rounded-xl bg-[var(--app-surface)] p-5 shadow-[var(--app-shadow)] ring-1 ring-[var(--app-soft-line)]"
        aria-label="Bugünkü çalışma durumu"
      >
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <span className="block text-xs font-semibold text-muted-foreground">Bugünkü ilerleme</span>
            <strong className="mt-1 block font-heading text-4xl font-semibold tracking-tight text-foreground tabular-nums">
              {progress}%
            </strong>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-3 py-1.5 text-xs font-medium text-foreground tabular-nums">
            <Flame className="size-3.5 text-[var(--spectrum-amber)]" aria-hidden="true" />
            <span>{core.streak ?? 0} gün seri</span>
          </div>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-subtle)]" aria-hidden="true">
          <div
            className="h-full rounded-full bg-primary transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted-foreground tabular-nums">
          <span>
            {completedCount}/{totalCount} görev tamamlandı
          </span>
          <span>{totalCount > 0 ? `${totalCount - completedCount} bekliyor` : "Serbest akış"}</span>
        </div>

        <Link
          href="/gunluk"
          data-primary-action="true"
          className={buttonVariants({ size: "lg", className: "h-11 w-full" })}
        >
          Çalışmaya başla <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

async function TodayFocus() {
  const core = await getDashboardCore();
  const completedCount = core.todayTasks.filter((task) => task.status === "tamamlandi").length;

  return (
    <section className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="app-eyebrow">Sıradaki</p>
          <h2 className="mt-1 font-heading text-xl font-semibold text-foreground sm:text-2xl">
            Bugünkü çalışma akışı
          </h2>
        </div>
        <Link
          href="/program"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-foreground transition-colors hover:bg-[var(--app-hover)] hover:text-primary"
        >
          Programı gör <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {core.todayTasks.length === 0 ? (
        <div className="rounded-xl border border-[var(--app-soft-line)] border-l-2 border-l-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-4">
          <h3 className="font-heading text-base font-semibold text-foreground">Bugün için planlı görev yok.</h3>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Gün boşsa uygulama seni metrik duvarıyla oyalamaz. Serbest çalışma gir veya program başlangıcını kontrol et.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-[var(--app-soft-line)] overflow-hidden rounded-xl bg-[var(--app-surface)] ring-1 ring-[var(--app-soft-line)]">
          {core.todayTasks.map((task, index) => {
            const completed = task.status === "tamamlandi";
            const current = index === completedCount;
            return (
              <li
                key={task.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:flex-nowrap sm:px-5",
                  completed && "bg-[var(--app-surface-strong)]",
                  current && "border-l-2 border-l-[var(--section-accent)]",
                )}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span
                    className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums ${
                      completed
                        ? "border-success bg-[color-mix(in_srgb,var(--success)_14%,var(--app-surface))] text-success"
                        : current
                          ? "border-[var(--section-accent)] bg-[color-mix(in_srgb,var(--section-accent)_10%,var(--app-surface))] text-[var(--section-accent)]"
                          : "border-[var(--app-line)] bg-[var(--app-surface)] text-muted-foreground"
                    }`}
                    aria-hidden="true"
                  >
                    {completed ? <Check className="size-4" /> : index + 1}
                  </span>
                  <div className="min-w-0">
                    <h3
                      className={`truncate font-heading text-sm font-semibold sm:text-base ${
                        completed ? "text-muted-foreground line-through" : "text-foreground"
                      }`}
                    >
                      {task.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{taskTypeLabel(task.type)}</p>
                  </div>
                </div>
                <span
                  className={`inline-flex min-h-7 shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    completed
                      ? "bg-[color-mix(in_srgb,var(--success)_12%,var(--app-surface))] text-success"
                      : current
                        ? "bg-[color-mix(in_srgb,var(--section-accent)_12%,var(--app-surface))] text-[var(--section-accent)]"
                        : "bg-[var(--app-surface-subtle)] text-muted-foreground"
                  }`}
                >
                  {completed ? "Tamamlandı" : current ? "Sıradaki" : "Bekliyor"}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

async function LearningSignals() {
  const [reviewCount, core, trend] = await Promise.all([getReviewQueueCount(), getDashboardCore(), getExamTrend()]);
  const summary = core.weekSummary;
  const trendDelta = trend?.previousNet !== null && trend?.previousNet !== undefined ? trend.latestNet - trend.previousNet : null;
  const weeklyMetrics = summary
    ? [
        ["Görev", ratio(summary.tasksCompleted, summary.tasksTotal)],
        ["Soru", ratio(summary.questionsActual, summary.questionsTarget)],
        ["Tekrar", ratio(summary.reviewsDone, summary.reviewsDue)],
      ] as const
    : [];

  return (
    <section className="flex flex-col gap-4" aria-label="Çalışma içgörüleri">
      <div>
        <p className="app-eyebrow">Sinyaller</p>
        <h2 className="mt-1 font-heading text-xl font-semibold text-foreground sm:text-2xl">
          Çalışma içgörüleri
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        <article className="flex flex-col justify-between gap-4 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">Tekrar kuyruğu</h3>
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--app-surface-subtle)] text-[var(--spectrum-cyan)]">
                <RotateCcw className="size-4" aria-hidden="true" />
              </span>
            </div>
            <strong className="mt-3 block font-heading text-4xl font-semibold text-foreground tabular-nums">
              {reviewCount}
            </strong>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Bugün hafızaya geri çağrılması gereken madde.
            </p>
          </div>
          <Link
            href="/tekrarlar"
            className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-[var(--app-hover)] hover:text-primary"
          >
            Kuyruğu aç <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">Risk alanı</h3>
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--app-surface-subtle)] text-warning">
                <AlertTriangle className="size-4" aria-hidden="true" />
              </span>
            </div>
            <strong className="mt-3 block font-heading text-4xl font-semibold text-foreground tabular-nums">
              {core.atRiskTopics.length}
            </strong>
            {core.atRiskTopics.length === 0 ? (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Şu anda öne çıkan kritik konu yok.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-1.5 text-sm text-foreground">
                {core.atRiskTopics.slice(0, 3).map((topic) => (
                  <li key={topic.id} className="truncate rounded-md bg-[var(--app-surface-strong)] px-2.5 py-1.5">
                    {topic.label}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] xl:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">Deneme ivmesi</h3>
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--app-surface-subtle)] text-[var(--spectrum-blue)]">
                <Gauge className="size-4" aria-hidden="true" />
              </span>
            </div>
            {trend ? (
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <strong className="font-heading text-4xl font-semibold text-foreground tabular-nums">
                  {trend.latestNet.toFixed(2)}
                </strong>
                {trendDelta !== null ? (
                  <em
                    className={cn(
                      `inline-flex items-center gap-1 text-sm font-semibold not-italic tabular-nums ${
                        trendDelta >= 0 ? "text-success" : "text-danger"
                      }`,
                    )}
                  >
                    {trendDelta >= 0 ? (
                      <TrendingUp className="size-4" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="size-4" aria-hidden="true" />
                    )}
                    {trendDelta > 0 ? "+" : ""}
                    {trendDelta.toFixed(2)}
                  </em>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Trend için deneme verisi bekleniyor.</p>
            )}
          </div>
          <Link
            href="/denemeler"
            className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-[var(--app-hover)] hover:text-primary"
          >
            Denemelere git <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] xl:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-muted-foreground">Hafta ritmi</h3>
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[var(--app-surface-subtle)] text-[var(--spectrum-indigo)]">
              <ClipboardList className="size-4" aria-hidden="true" />
            </span>
          </div>
          {summary ? (
            <div className="grid grid-cols-3 gap-3">
              {weeklyMetrics.map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] p-3"
                >
                  <strong className="block font-heading text-2xl font-semibold text-foreground tabular-nums sm:text-3xl">
                    {value ?? "—"}%
                  </strong>
                  <span className="mt-1 block text-xs font-medium text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">Haftalık ritim ilk kayıtlarla oluşacak.</p>
          )}
        </article>

        <article className="flex items-center justify-between gap-5 rounded-xl bg-[var(--app-surface)] p-5 ring-1 ring-[var(--app-soft-line)] md:col-span-2 xl:col-span-6">
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-muted-foreground">Disiplin</h3>
            <p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">
              Planla gerçek çalışma arasındaki uyum.
            </p>
          </div>
          <DisiplinHalkasi score={core.disciplineScore} className="shrink-0 [--primary:var(--section-accent)]" />
        </article>
      </div>
    </section>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await searchParams;

  return (
    <div className="app-page flex flex-col gap-7">
      {params.onboarding === "pending" ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--app-line)] border-l-4 border-l-[var(--section-accent)] bg-[var(--app-surface)] px-4 py-3 text-sm font-medium text-foreground shadow-[var(--app-shadow)]"
        >
          Program hazırlanıyor; çalışma alanı kısa süre içinde otomatik güncellenecek.
        </div>
      ) : null}

      <Suspense fallback={null}><InsightSection /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-60" />}><HomeHeader /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-72" />}><TodayFocus /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-56" />}><LearningSignals /></Suspense>
    </div>
  );
}
