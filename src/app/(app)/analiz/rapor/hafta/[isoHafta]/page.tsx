import Link from "next/link";
import { Badge } from "@/components/ui/badge";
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
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">
          Haftalık Rapor · {isoHafta} ({data.startDate} – {data.endDate})
        </h1>
        <Link href="/analiz/rapor" className="text-sm text-muted-foreground underline">
          ← Raporlar
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hafta KPI&apos;ları</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5 text-sm">
          {!data.kpis ? (
            <p className="text-muted-foreground">Bu hafta için veri yok.</p>
          ) : (
            <>
              <span>Görev tamamlama: {ratio(data.kpis.tasksCompleted, data.kpis.tasksTotal) ?? "—"}%</span>
              <span>
                Soru hedefi gerçekleşme: {ratio(data.kpis.questionsActual, data.kpis.questionsTarget) ?? "—"}%
              </span>
              <span>Tekrar tamamlama: {ratio(data.kpis.reviewsDone, data.kpis.reviewsDue) ?? "—"}%</span>
              <span>Devir oranı: {ratio(data.kpis.tasksCarried, data.kpis.tasksTotal) ?? "—"}%</span>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ders Bazlı İlerleme</CardTitle>
        </CardHeader>
        <CardContent>
          {data.subjectProgress.every((s) => s.questionCount === 0) ? (
            <p className="text-sm text-muted-foreground">Bu hafta çalışma kaydı yok.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {data.subjectProgress.map((s) => (
                <li key={s.subjectId}>
                  {s.subjectName}: {s.questionCount} soru
                  {s.accuracyPct !== null ? ` · %${s.accuracyPct.toFixed(0)} doğruluk` : ""}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>En İyi 3 Konu</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1 text-sm">
              {data.bestTopics.map((t) => (
                <li key={t.id}>
                  {t.subjectName} · {t.name} — {t.masteryScore}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>En Kötü 3 Konu</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1 text-sm">
              {data.worstTopics.map((t) => (
                <li key={t.id}>
                  {t.subjectName} · {t.name} — {t.masteryScore}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Yanlış Defteri</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <span>
            Bu hafta açılan: {data.wrongOpened} · Bu hafta çözülen: {data.wrongResolved}
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gelecek Haftanın Program Önizlemesi</CardTitle>
        </CardHeader>
        <CardContent>
          {data.nextWeekTasks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Gelecek hafta için planlı görev yok.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {data.nextWeekTasks.map((t) => (
                <li key={t.id}>
                  {t.date} · {t.title}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Odak Önerileri</CardTitle>
        </CardHeader>
        <CardContent>
          {data.focusInsights.length === 0 ? (
            <p className="text-sm text-muted-foreground">Bu hafta üretilmiş içgörü yok.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.focusInsights.map((i) => (
                <li key={i.id} className="flex items-center gap-2 text-sm">
                  <Badge variant="outline">{i.severity}</Badge>
                  {i.title}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
