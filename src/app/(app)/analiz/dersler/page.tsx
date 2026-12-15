import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getDerslerData, type DersCard } from "./data";

/** Küçük satır-içi SVG çizgi grafiği — sayfa-yerel görüntüleme yardımcısı. */
function InlineSparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) {
    return <span className="text-xs text-muted-foreground tabular-nums">Yeterli veri yok</span>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${92 - ((v - min) / range) * 84}`)
    .join(" ");
  const latest = values[values.length - 1] ?? 0;

  return (
    <div className="flex items-center gap-2.5">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}: son değer ${latest.toFixed(1)}`}
        className="h-7 w-20 shrink-0 text-[var(--section-accent)]"
      >
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-xs font-semibold text-foreground tabular-nums">{latest.toFixed(1)}</span>
    </div>
  );
}

function DersCardView({ ders }: { ders: DersCard }) {
  const completionPct =
    ders.totalTopics > 0 ? Math.round((100 * ders.completedTopics) / ders.totalTopics) : 0;
  const weightDelta =
    ders.weightTargetSharePct !== null && ders.weightActualSharePct !== null
      ? ders.weightActualSharePct - ders.weightTargetSharePct
      : null;

  return (
    <Card className="border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]">
      <CardHeader className="border-b border-[var(--app-soft-line)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base font-semibold text-foreground">
              <h2>{ders.name}</h2>
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {ders.completedTopics}/{ders.totalTopics} konu tamamlandı (%{completionPct})
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${
              ders.openWrongCount > 0
                ? "bg-[var(--danger)]/10 text-[var(--danger)]"
                : "bg-[var(--app-surface-subtle)] text-muted-foreground"
            }`}
          >
            {ders.openWrongCount} açık yanlış
          </span>
        </div>
        <Progress
          value={completionPct}
          aria-label={`${ders.name} konu ilerlemesi`}
          className="mt-2"
        />
      </CardHeader>

      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--app-surface-subtle)] p-2.5">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-muted-foreground">Çözülen</span>
            <strong className="mt-0.5 block text-base font-semibold text-foreground tabular-nums">
              {ders.totalQuestions}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-muted-foreground">Genel</span>
            <strong className="mt-0.5 block text-base font-semibold text-foreground tabular-nums">
              {ders.accuracyOverall !== null ? `%${ders.accuracyOverall.toFixed(0)}` : "—"}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-muted-foreground">Son 14 gün</span>
            <strong className="mt-0.5 block text-base font-semibold text-foreground tabular-nums">
              {ders.accuracyLast14 !== null ? `%${ders.accuracyLast14.toFixed(0)}` : "—"}
            </strong>
          </div>
        </div>

        {(ders.weakTopics.length > 0 || ders.strongTopics.length > 0) && (
          <div className="flex flex-col gap-1.5">
            {ders.weakTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger)]">
                  <span className="size-1.5 rounded-full bg-[var(--danger)]" aria-hidden="true" />
                  Zayıf:
                </span>
                {ders.weakTopics.slice(0, 3).map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-2 py-0.5 text-xs text-foreground"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
            {ders.strongTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--success)]">
                  <span className="size-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
                  Güçlü:
                </span>
                {ders.strongTopics.slice(0, 3).map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-2 py-0.5 text-xs text-foreground"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-[var(--app-soft-line)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Son 5 deneme net</span>
            <InlineSparkline values={ders.last5ExamNets} label={`${ders.name} son 5 deneme net`} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Günlük hacim (14 gün)</span>
            <InlineSparkline values={ders.dailyVolume} label={`${ders.name} 14 günlük soru hacmi`} />
          </div>
        </div>

        <div className="flex flex-col gap-1 border-t border-[var(--app-soft-line)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Ağırlık uyumu</span>
            {weightDelta !== null && (
              <span
                className={`text-xs font-semibold tabular-nums ${
                  Math.abs(weightDelta) <= 3
                    ? "text-[var(--success)]"
                    : "text-[var(--warning)]"
                }`}
              >
                {weightDelta >= 0 ? "+" : ""}
                {weightDelta.toFixed(1)} puan
              </span>
            )}
          </div>
          {ders.weightTargetSharePct !== null && ders.weightActualSharePct !== null ? (
            <span className="text-xs text-foreground tabular-nums">
              Çalışma payı: %{ders.weightActualSharePct.toFixed(1)} · Plan hedefi: %
              {ders.weightTargetSharePct.toFixed(1)}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Henüz ağırlık verisi yok.</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Bölüm 6.4 — Dersler: altı ders sağlık kartı. */
export default async function DerslerPage() {
  const dersler = await getDerslerData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-5 border-b border-[var(--app-line)] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="app-eyebrow">Stratejik analiz</p>
          <h1 className="app-page-heading mt-3">Derslerin sağlık haritası.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Çalışma hacmi, doğruluk ve güncellik sinyallerini birlikte değerlendir.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/analiz/konular"
            className={`${buttonVariants({ variant: "outline", size: "default" })} min-h-11 sm:min-h-10`}
          >
            Konulara git
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </header>
      {dersler.length === 0 ? (
        <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-medium text-foreground">Henüz ders sağlık verisi oluşmadı.</p>
          <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
            Günlük soru girişi ve deneme sonuçları eklendikçe derslerin doğruluk ve hacim sinyalleri burada toplanır.
          </p>
          <Link
            href="/gunluk"
            className={`${buttonVariants({ variant: "default", size: "default" })} mt-4 min-h-11`}
          >
            Günlük çalışmaya git
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dersler.map((ders) => (
            <DersCardView key={ders.id} ders={ders} />
          ))}
        </div>
      )}
    </div>
  );
}
