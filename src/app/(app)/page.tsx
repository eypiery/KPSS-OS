import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, ClipboardList, Gauge, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    soru_cozumu: "Soru çözümü",
    tekrar: "Tekrar",
    deneme: "Deneme",
  }[type] ?? type.replaceAll("_", " ");
}

function StageSkeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton min-h-40 rounded-xl", className)} />;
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
    <section className="home-hero">
      <div className="home-hero__copy">
        <p className="home-kicker">Bugün</p>
        <h1>Çalışma alanın hazır.</h1>
        <p>
          Plan, tekrar ve performans sinyallerini aynı yerde gör. Önce bugünkü işi netleştir, sonra ayrıntıya gir.
        </p>
      </div>
      <div className="home-state-panel" aria-label="Bugünkü çalışma durumu">
        <div>
          <span className="home-state-panel__label">Bugünkü ilerleme</span>
          <strong>{progress}%</strong>
        </div>
        <div className="home-state-panel__line" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
        <div className="home-state-panel__meta">
          <span>{completedCount}/{totalCount} görev</span>
          <span>{core.streak ?? 0} gün seri</span>
        </div>
        <Link href="/gunluk">
          <Button type="button" className="mt-5 h-11 w-full">
            Çalışmaya başla <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </Link>
        {!totalCount ? (
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            {programStartInfo
              ? `Program ${programStartInfo.startsInDays} gün sonra başlıyor. Bu arada serbest çalışma kaydı oluşturabilirsin.`
              : "Bugün için planlı görev görünmüyor. Programı kontrol edebilir veya serbest çalışma girebilirsin."}
          </p>
        ) : null}
      </div>
    </section>
  );
}

async function TodayFocus() {
  const core = await getDashboardCore();
  const completedCount = core.todayTasks.filter((task) => task.status === "tamamlandi").length;

  return (
    <section className="home-section">
      <div className="home-section__head">
        <div>
          <p className="home-kicker">Sıradaki</p>
          <h2>Bugünkü çalışma akışı</h2>
        </div>
        <Link href="/program" className="home-text-link">
          Programı gör <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {core.todayTasks.length === 0 ? (
        <div className="home-empty">
          <h3>Bugün için planlı görev yok.</h3>
          <p>Gün boşsa uygulama seni metrik duvarıyla oyalamaz. Serbest çalışma gir veya program başlangıcını kontrol et.</p>
        </div>
      ) : (
        <ol className="home-task-list">
          {core.todayTasks.map((task, index) => {
            const completed = task.status === "tamamlandi";
            const current = index === completedCount;
            return (
              <li key={task.id} className={cn("home-task-row", completed && "is-complete", current && "is-current")}>
                <span className="home-task-row__marker">{completed ? <Check className="size-4" aria-hidden="true" /> : index + 1}</span>
                <div className="min-w-0">
                  <h3>{task.title}</h3>
                  <p>{taskTypeLabel(task.type)}</p>
                </div>
                <span className="home-task-row__state">{completed ? "Tamamlandı" : current ? "Sıradaki" : "Bekliyor"}</span>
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
    <section className="home-signal-grid" aria-label="Çalışma içgörüleri">
      <div className="home-signal home-signal--review">
        <div className="home-signal__icon"><RotateCcw className="size-4" aria-hidden="true" /></div>
        <span>Tekrar kuyruğu</span>
        <strong>{reviewCount}</strong>
        <p>Bugün hafızaya geri çağrılması gereken madde.</p>
        <Link href="/tekrarlar" className="home-text-link">Kuyruğu aç <ArrowRight className="size-4" aria-hidden="true" /></Link>
      </div>

      <div className="home-signal home-signal--risk">
        <div className="home-signal__icon"><AlertTriangle className="size-4" aria-hidden="true" /></div>
        <span>Risk alanı</span>
        <strong>{core.atRiskTopics.length}</strong>
        {core.atRiskTopics.length === 0 ? (
          <p>Şu anda öne çıkan kritik konu yok.</p>
        ) : (
          <ol>
            {core.atRiskTopics.slice(0, 3).map((topic) => <li key={topic.id}>{topic.label}</li>)}
          </ol>
        )}
      </div>

      <div className="home-signal home-signal--exam">
        <div className="home-signal__icon"><Gauge className="size-4" aria-hidden="true" /></div>
        <span>Deneme ivmesi</span>
        {trend ? (
          <div className="home-net">
            <strong>{trend.latestNet.toFixed(2)}</strong>
            {trendDelta !== null ? (
              <em className={cn(trendDelta >= 0 ? "text-success" : "text-danger")}>
                {trendDelta >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                {trendDelta > 0 ? "+" : ""}{trendDelta.toFixed(2)}
              </em>
            ) : null}
          </div>
        ) : <p>Trend için deneme verisi bekleniyor.</p>}
        <Link href="/denemeler" className="home-text-link">Denemelere git <ArrowRight className="size-4" aria-hidden="true" /></Link>
      </div>

      <div className="home-signal home-signal--week">
        <div className="home-signal__icon"><ClipboardList className="size-4" aria-hidden="true" /></div>
        <span>Hafta ritmi</span>
        {summary ? (
          <div className="home-week">
            {weeklyMetrics.map(([label, value]) => (
              <div key={label}><strong>{value ?? "—"}%</strong><span>{label}</span></div>
            ))}
          </div>
        ) : <p>Haftalık ritim ilk kayıtlarla oluşacak.</p>}
      </div>

      <div className="home-signal home-signal--discipline">
        <span>Disiplin</span>
        <div className="flex items-center justify-between gap-5">
          <p>Planla gerçek çalışma arasındaki uyum.</p>
          <DisiplinHalkasi score={core.disciplineScore} className="shrink-0 [--primary:var(--section-accent)]" />
        </div>
      </div>
    </section>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = await searchParams;

  return (
    <div className="app-page home-page">
      {params.onboarding === "pending" ? (
        <div className="home-notice">Program hazırlanıyor; çalışma alanı kısa süre içinde otomatik güncellenecek.</div>
      ) : null}

      <Suspense fallback={null}><InsightSection /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-72" />}><HomeHeader /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-80" />}><TodayFocus /></Suspense>
      <Suspense fallback={<StageSkeleton className="min-h-56" />}><LearningSignals /></Suspense>
    </div>
  );
}
