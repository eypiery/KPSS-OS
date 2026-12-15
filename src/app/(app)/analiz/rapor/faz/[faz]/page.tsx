import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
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
          <p className="app-eyebrow">Faz kapanış raporu</p>
          <h1 className="app-page-heading mt-2">{faz}</h1>
          {data.startDate && data.endDate && (
            <p className="mt-2 text-sm text-muted-foreground tabular-nums">
              Aralık: {data.startDate} – {data.endDate}
            </p>
          )}
        </div>
      </header>

      {!data.startDate || !data.endDate ? (
        <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-medium text-foreground">Bu faz için veri bulunamadı.</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Program günleri ve günlük çalışma kayıtları oluştukça faz özeti burada görünür.
          </p>
        </div>
      ) : (
        <>
          <section aria-label="Faz göstergeleri" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Görev tamamlama</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.tasksCompleted, data.tasksTotal) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Soru hedefi gerçekleşme</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.questionsActual, data.questionsTarget) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Devir oranı</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-foreground tabular-nums">
                {ratio(data.tasksCarried, data.tasksTotal) ?? "—"}%
              </strong>
            </div>
            <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-4">
              <span className="block text-xs text-muted-foreground">Toplam çözülen soru</span>
              <strong className="mt-1.5 block text-2xl font-semibold text-[var(--section-accent)] tabular-nums">
                {data.questionsActual}
              </strong>
            </div>
          </section>

          <Card className="border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Ağırlık Uyumu (faz aralığı)</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.weightCompliance.length === 0 ? (
                <p className="text-sm text-muted-foreground">Henüz yeterli veri yok.</p>
              ) : (
                <ul className="divide-y divide-[var(--app-soft-line)] text-sm">
                  {data.weightCompliance.map((w) => {
                    const delta =
                      w.actualSharePct !== null && w.targetSharePct !== null
                        ? w.actualSharePct - w.targetSharePct
                        : null;
                    return (
                      <li
                        key={w.subjectId}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <span className="font-medium text-foreground">{w.subjectName}</span>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                          <span>
                            Çalışma payı:{" "}
                            <strong className="text-foreground">
                              {w.actualSharePct !== null ? `%${w.actualSharePct.toFixed(1)}` : "—"}
                            </strong>
                          </span>
                          <span>
                            Plan hedefi:{" "}
                            <strong className="text-foreground">
                              {w.targetSharePct !== null ? `%${w.targetSharePct.toFixed(1)}` : "—"}
                            </strong>
                          </span>
                          {delta !== null && (
                            <span
                              className={`font-semibold ${
                                Math.abs(delta) <= 3 ? "text-[var(--success)]" : "text-[var(--warning)]"
                              }`}
                            >
                              {delta >= 0 ? "+" : ""}
                              {delta.toFixed(1)} puan
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
