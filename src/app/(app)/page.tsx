import { Suspense } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

/** Sunum-katmanı yardımcısı — bölme-sıfıra korumalı yüzde; hiçbir iş kuralı içermez. */
function ratio(actual: number, target: number): number | null {
  return target > 0 ? Math.round((100 * actual) / target) : null;
}

/** Kart yüklenirken gösterilen nötr iskelet — veri gelene kadar düzeni korur (Bölüm 26.2). */
function CardSkeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-40 rounded-lg border border-border", className)} />;
}

async function InsightSection() {
  const activeInsight = await getActiveInsight();
  return activeInsight ? <AktifIcgoruSeridi insight={activeInsight} /> : null;
}

async function TodayOrderCard() {
  const [core, programStartInfo] = await Promise.all([getDashboardCore(), getProgramStartInfo()]);
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Bugünün Emri</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {core.todayTasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {programStartInfo
              ? `Programınız ${programStartInfo.startsInDays} gün sonra (${programStartInfo.startDate}) başlıyor.`
              : "Bugün için planlı görev yok."}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {core.todayTasks.map((task) => (
              <li
                key={task.id}
                className="flex items-center justify-between rounded-md border border-border px-2.5 py-1.5 text-sm"
              >
                <span className={task.status === "tamamlandi" ? "text-muted-foreground line-through" : ""}>
                  {task.title}
                </span>
                {task.status === "tamamlandi" && <Badge variant="outline">Tamamlandı</Badge>}
              </li>
            ))}
          </ul>
        )}
        <Link href="/gunluk" className="w-fit">
          <Button type="button">Güne Başla →</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

async function ReviewQueueCard() {
  const reviewQueueCount = await getReviewQueueCount();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tekrar Kuyruğu</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {reviewQueueCount === 0 ? (
          <p className="text-sm text-muted-foreground">Bugün için vadesi gelen tekrar yok.</p>
        ) : (
          <p className="text-sm">{reviewQueueCount} madde bekliyor.</p>
        )}
        <Link href="/tekrarlar" className="w-fit">
          <Button type="button">Tekrarı Başlat</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

async function AtRiskCard() {
  const core = await getDashboardCore();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Unutma Riski</CardTitle>
      </CardHeader>
      <CardContent>
        {core.atRiskTopics.length === 0 ? (
          <p className="text-sm text-muted-foreground">Riskli konu yok.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {core.atRiskTopics.map((topic) => (
              <li key={topic.id}>
                <Link href="/tekrarlar" className="text-sm underline">
                  {topic.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

async function TrendCard() {
  const examTrend = await getExamTrend();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Trend</CardTitle>
      </CardHeader>
      <CardContent>
        {!examTrend ? (
          <p className="text-sm text-muted-foreground">Henüz deneme verisi yok.</p>
        ) : (
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold tabular-nums">{examTrend.latestNet.toFixed(2)} net</span>
            {examTrend.previousNet !== null ? (
              (() => {
                const delta = examTrend.latestNet - examTrend.previousNet;
                const sign = delta > 0 ? "+" : "";
                return (
                  <span
                    className={cn(
                      "text-sm tabular-nums",
                      delta > 0 && "text-success",
                      delta < 0 && "text-danger",
                      delta === 0 && "text-muted-foreground",
                    )}
                  >
                    {sign}
                    {delta.toFixed(2)}
                  </span>
                );
              })()
            ) : (
              <span className="text-sm text-muted-foreground">önceki deneme yok</span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

async function WeekSummaryCard() {
  const core = await getDashboardCore();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hafta Özeti</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {!core.weekSummary ? (
          <p className="text-muted-foreground">Henüz veri yok.</p>
        ) : (
          <>
            <span>Görev tamamlama: {ratio(core.weekSummary.tasksCompleted, core.weekSummary.tasksTotal) ?? "—"}%</span>
            <span>
              Soru hedefi gerçekleşme:{" "}
              {ratio(core.weekSummary.questionsActual, core.weekSummary.questionsTarget) ?? "—"}%
            </span>
            <span>Tekrar tamamlama: {ratio(core.weekSummary.reviewsDone, core.weekSummary.reviewsDue) ?? "—"}%</span>
            <span>Devir oranı: {ratio(core.weekSummary.tasksCarried, core.weekSummary.tasksTotal) ?? "—"}%</span>
            <span>Seri: {core.streak ?? 0} gün</span>
          </>
        )}
      </CardContent>
    </Card>
  );
}

async function DisciplineCard() {
  const core = await getDashboardCore();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Disiplin</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-center">
        <DisiplinHalkasi score={core.disciplineScore} />
      </CardContent>
    </Card>
  );
}

/**
 * Bölüm 6.1/15.1 — Dashboard (Komuta Ekranı). Tamamen sunucu bileşeni:
 * hiçbir widget istemci state'ine ihtiyaç duymaz (yalnızca `<Link>`
 * navigasyonu — Bölüm 23.2 "sıfıra yakın istemci JS").
 *
 * Bölüm 23.4 — her kart kendi `<Suspense>` sınırında akar: sayfa kabuğu
 * (grid, başlıklar) HİÇBİR veriyi beklemeden anında render olur; her kart
 * kendi verisi hazır olduğunda (React'ın streaming SSR'ı ile) yerine gelir.
 * Önceden tek bir `getDashboardData()` tüm kartları bloke ediyordu — en
 * yavaş sorgu, en hızlı kartın da görünmesini geciktiriyordu. `getDashboardCore`
 * `cache()`'li olduğundan dört farklı bileşenden çağrılsa da sorgu seti bir
 * kez çalışır (bkz. `dashboard-data.ts`).
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // P1-Eb — PRIMARY provisioning (`auth/confirm/route.ts`) nadiren
  // başarısız olursa kullanıcı buraya `?onboarding=pending` ile düşer;
  // RECOVERY (`(app)/layout.tsx`) sessizce tekrar dener, burası yalnızca
  // nötr bir durum mesajı gösterir (Bölüm 26.2 — boş/hata durumu paniğe
  // yol açmamalı).
  const params = await searchParams;
  const onboardingPending = params.onboarding === "pending";

  return (
    <div className="flex flex-col gap-4 p-6">
      {onboardingPending ? (
        <div className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          Programınız hazırlanıyor, kısa süre içinde tekrar denenecek.
        </div>
      ) : null}
      <Suspense fallback={null}>
        <InsightSection />
      </Suspense>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Suspense fallback={<CardSkeleton className="lg:col-span-2" />}>
          <TodayOrderCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <ReviewQueueCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <AtRiskCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <TrendCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <WeekSummaryCard />
        </Suspense>
        <Suspense fallback={<CardSkeleton />}>
          <DisciplineCard />
        </Suspense>
      </div>
    </div>
  );
}
