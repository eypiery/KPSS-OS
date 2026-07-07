import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AktifIcgoruSeridi } from "@/components/dashboard/aktif-icgoru-seridi";
import { DisiplinHalkasi } from "@/components/dashboard/disiplin-halkasi";
import { getDashboardData } from "./dashboard-data";

/** Sunum-katmanı yardımcısı — bölme-sıfıra korumalı yüzde; hiçbir iş kuralı içermez. */
function ratio(actual: number, target: number): number | null {
  return target > 0 ? Math.round((100 * actual) / target) : null;
}

/**
 * Bölüm 6.1/15.1 — Dashboard (Komuta Ekranı). Tamamen sunucu bileşeni:
 * hiçbir widget istemci state'ine ihtiyaç duymaz (yalnızca `<Link>`
 * navigasyonu — Bölüm 23.2 "sıfıra yakın istemci JS"). Tüm veriler
 * `dashboard-data.ts` üzerinden, Nightly Cron'un (S2-C) zaten ürettiği
 * tablolardan okunur; burada hiçbir hesaplama yapılmaz.
 */
export default async function DashboardPage() {
  const data = await getDashboardData();

  return (
    <div className="flex flex-col gap-4 p-6">
      {data.activeInsight && <AktifIcgoruSeridi insight={data.activeInsight} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Bugünün Emri</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {data.todayTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bugün için planlı görev yok.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {data.todayTasks.map((task) => (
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

        <Card>
          <CardHeader>
            <CardTitle>Tekrar Kuyruğu</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {data.reviewQueueCount === 0 ? (
              <p className="text-sm text-muted-foreground">Bugün için vadesi gelen tekrar yok.</p>
            ) : (
              <p className="text-sm">{data.reviewQueueCount} madde bekliyor.</p>
            )}
            <Link href="/tekrarlar" className="w-fit">
              <Button type="button">Tekrarı Başlat</Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Unutma Riski</CardTitle>
          </CardHeader>
          <CardContent>
            {data.atRiskTopics.length === 0 ? (
              <p className="text-sm text-muted-foreground">Riskli konu yok.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {data.atRiskTopics.map((topic) => (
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

        <Card>
          <CardHeader>
            <CardTitle>Trend</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">Henüz deneme verisi yok.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Hafta Özeti</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5 text-sm">
            {!data.weekSummary ? (
              <p className="text-muted-foreground">Henüz veri yok.</p>
            ) : (
              <>
                <span>
                  Görev tamamlama: {ratio(data.weekSummary.tasksCompleted, data.weekSummary.tasksTotal) ?? "—"}%
                </span>
                <span>
                  Soru hedefi gerçekleşme:{" "}
                  {ratio(data.weekSummary.questionsActual, data.weekSummary.questionsTarget) ?? "—"}%
                </span>
                <span>
                  Tekrar tamamlama: {ratio(data.weekSummary.reviewsDone, data.weekSummary.reviewsDue) ?? "—"}%
                </span>
                <span>
                  Devir oranı: {ratio(data.weekSummary.tasksCarried, data.weekSummary.tasksTotal) ?? "—"}%
                </span>
                <span>Seri: {data.streak ?? 0} gün</span>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Disiplin</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-center">
            <DisiplinHalkasi score={data.disciplineScore} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
