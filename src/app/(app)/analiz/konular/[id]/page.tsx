import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MISTAKE_REASON_LABELS, STATUS_LABELS } from "@/app/(app)/yanlislar/labels";
import { getKonuDetay } from "./data";
import { CompleteTopicButton } from "./complete-topic-button";

const REVIEW_RESULT_LABELS: Record<string, string> = {
  unuttum: "Unuttum",
  kismen: "Kısmen",
  hatirladim: "Hatırladım",
};

/** Bölüm 6.5 — Konu detayı. */
export default async function KonuDetayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const konu = await getKonuDetay(id);
  if (!konu) notFound();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-5 border-b border-[var(--app-line)] pb-7">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/analiz/konular"
            className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-2 min-h-10 gap-1.5 text-muted-foreground`}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Konulara dön
          </Link>
          <Badge variant="outline" className="tabular-nums">
            Hakimiyet: {konu.masteryScore}
          </Badge>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="app-eyebrow">{konu.subjectName}</p>
            <h1 className="app-page-heading mt-2">{konu.name}</h1>
          </div>
          <CompleteTopicButton topicId={konu.id} isCompleted={konu.isCompleted} />
        </div>
      </header>

      <Card className="border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]">
        <CardHeader className="border-b border-[var(--app-soft-line)]">
          <CardTitle>
            <h2>Hakimiyet Bileşen Dökümü</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {konu.masteryComponents ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
                <span className="block text-xs text-muted-foreground">Doğruluk (son 50 soru)</span>
                <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
                  %{konu.masteryComponents.accuracy.toFixed(0)}
                </strong>
              </div>
              <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
                <span className="block text-xs text-muted-foreground">SR seviyesi</span>
                <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
                  {konu.masteryComponents.srLevel}
                </strong>
              </div>
              <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
                <span className="block text-xs text-muted-foreground">Deneme bileşeni</span>
                <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
                  {konu.masteryComponents.exam !== null
                    ? `%${konu.masteryComponents.exam.toFixed(0)}`
                    : "Veri yok"}
                </strong>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Henüz hesaplanmadı (gece değerlendirmesinde güncellenir).
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Yanlış Kayıtları</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {konu.wrongAnswers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bu konu için açık veya çözülmüş yanlış kaydı yok.</p>
            ) : (
              konu.wrongAnswers.map((wa) => (
                <div
                  key={wa.id}
                  className="flex flex-col gap-2 border-b border-[var(--app-soft-line)] pb-3 text-sm last:border-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {MISTAKE_REASON_LABELS[wa.mistakeReason as keyof typeof MISTAKE_REASON_LABELS] ??
                        wa.mistakeReason}
                    </Badge>
                    <Badge variant={wa.status === "cozuldu" ? "default" : "outline"}>
                      {STATUS_LABELS[wa.status as keyof typeof STATUS_LABELS] ?? wa.status}
                    </Badge>
                  </div>
                  <p className="max-w-prose leading-relaxed text-muted-foreground">
                    {wa.correctReasoning}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>SR Geçmişi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {konu.srReviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">Henüz tekrar yapılmadı.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)]">
                {konu.srReviews.map((review) => (
                  <li key={review.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-medium text-foreground">
                      {REVIEW_RESULT_LABELS[review.result] ?? review.result}
                    </span>
                    <span className="rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                      Adım {review.stepBefore} → {review.stepAfter}
                    </span>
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
