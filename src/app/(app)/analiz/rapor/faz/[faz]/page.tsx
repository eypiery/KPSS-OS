import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getFazRaporData } from "./data";

/** Sunum-katmanı yardımcısı — bölme-sıfıra korumalı yüzde (Dashboard'daki `ratio()` emsali). */
function ratio(actual: number, target: number): number | null {
  return target > 0 ? Math.round((100 * actual) / target) : null;
}

/** Bölüm 6.12 — Faz kapanış raporu: türetilmiş RSC sayfası. */
export default async function FazRaporuPage({ params }: { params: Promise<{ faz: string }> }) {
  const { faz } = await params;
  const data = await getFazRaporData(faz);

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">Faz Kapanış Raporu · {faz}</h1>
        <Link href="/analiz/rapor" className="text-sm text-muted-foreground underline">
          ← Raporlar
        </Link>
      </div>

      {!data.startDate || !data.endDate ? (
        <p className="text-sm text-muted-foreground">Bu faz için veri yok.</p>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                Faz Aralığı: {data.startDate} – {data.endDate}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5 text-sm">
              <span>Görev tamamlama: {ratio(data.tasksCompleted, data.tasksTotal) ?? "—"}%</span>
              <span>Soru hedefi gerçekleşme: {ratio(data.questionsActual, data.questionsTarget) ?? "—"}%</span>
              <span>Devir oranı: {ratio(data.tasksCarried, data.tasksTotal) ?? "—"}%</span>
              <span>Toplam çözülen soru: {data.questionsActual}</span>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Ağırlık Uyumu (faz aralığı)</CardTitle>
            </CardHeader>
            <CardContent>
              {data.weightCompliance.length === 0 ? (
                <p className="text-sm text-muted-foreground">Henüz yeterli veri yok.</p>
              ) : (
                <ul className="flex flex-col gap-1 text-sm">
                  {data.weightCompliance.map((w) => (
                    <li key={w.subjectId}>
                      {w.subjectName}: çalışma payı{" "}
                      {w.actualSharePct !== null ? `%${w.actualSharePct.toFixed(1)}` : "—"} · plan hedefi{" "}
                      {w.targetSharePct !== null ? `%${w.targetSharePct.toFixed(1)}` : "—"}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
