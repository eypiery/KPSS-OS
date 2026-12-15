import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getActiveInsight } from "../../../dashboard-data";
import { EXAM_TYPE_LABELS } from "../../labels";
import { getExamAnalysis } from "./data";

function trendArrow(current: number, previous: number | null): string {
  if (previous === null) return "";
  if (current > previous) return "↑";
  if (current < previous) return "↓";
  return "→";
}

/** Bölüm 6.10, madde 3 — boş/yanlış dengesi: mevcut D/Y/B verisinin oranları (sunum-katmanı). */
function questionBalance(correct: number, wrong: number, blank: number) {
  const total = correct + wrong + blank;
  if (total === 0) return { correctPct: 0, wrongPct: 0, blankPct: 0 };
  return {
    correctPct: (100 * correct) / total,
    wrongPct: (100 * wrong) / total,
    blankPct: (100 * blank) / total,
  };
}

/**
 * Bölüm 6.10/15.5 — Deneme Analizi: türetilmiş RSC (ayrı tablo yok, RT2-16).
 * Hero net + hedef açığı, ders karşılaştırma okları, boş/yanlış dengesi,
 * süre (girildiyse), konu ısı haritası (kırılım varsa), Aksiyon Bloğu.
 */
export default async function DenemeAnaliziPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [analysis, activeInsight] = await Promise.all([getExamAnalysis(id), getActiveInsight()]);
  if (!analysis) notFound();

  const netGap = analysis.targetNetTotal !== null ? analysis.totalNet - analysis.targetNetTotal : null;

  const totalCorrect = analysis.subjectRows.reduce((sum, r) => sum + r.correct, 0);
  const totalWrong = analysis.subjectRows.reduce((sum, r) => sum + r.wrong, 0);
  const totalBlank = analysis.subjectRows.reduce((sum, r) => sum + r.blank, 0);
  const balance = questionBalance(totalCorrect, totalWrong, totalBlank);

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/denemeler"
            className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-2 min-h-10 gap-1.5 text-muted-foreground`}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Denemelere dön
          </Link>
          <Link
            href={`/denemeler/${id}/duzenle`}
            className={`${buttonVariants({ variant: "outline", size: "sm" })} min-h-10 gap-1.5`}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            Düzenle
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline">
            {EXAM_TYPE_LABELS[analysis.type as keyof typeof EXAM_TYPE_LABELS] ?? analysis.type}
          </Badge>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {analysis.date}
          </span>
        </div>

        <h1 className="app-page-heading">{analysis.name}</h1>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card className="border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]">
          <CardContent className="flex flex-col items-start justify-center gap-2 py-2">
            <span className="text-xs font-semibold text-muted-foreground">Toplam Net</span>
            <div className="flex flex-wrap items-baseline gap-3">
              <strong className="text-5xl font-semibold text-[var(--section-accent)] tabular-nums">
                {analysis.totalNet.toFixed(2)}
              </strong>
              {analysis.previousTotalNet !== null && (
                <span className="text-sm font-medium text-muted-foreground tabular-nums">
                  {trendArrow(analysis.totalNet, analysis.previousTotalNet)} önceki:{" "}
                  {analysis.previousTotalNet.toFixed(2)}
                </span>
              )}
            </div>
            {netGap !== null ? (
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                Hedef net: <strong className="text-foreground">{analysis.targetNetTotal!.toFixed(2)}</strong> · Açık:{" "}
                <strong className={netGap >= 0 ? "text-[var(--success)]" : "text-[var(--danger)]"}>
                  {netGap >= 0 ? "+" : ""}
                  {netGap.toFixed(2)}
                </strong>
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Hedef net tanımlı değil.</p>
            )}
          </CardContent>
        </Card>

        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Boş/Yanlış Dengesi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div
              role="img"
              aria-label={`Doğru %${balance.correctPct.toFixed(0)}, Yanlış %${balance.wrongPct.toFixed(0)}, Boş %${balance.blankPct.toFixed(0)}`}
              className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--app-surface-subtle)]"
            >
              <div
                style={{ width: `${balance.correctPct}%` }}
                className="h-full bg-[var(--success)]"
              />
              <div
                style={{ width: `${balance.wrongPct}%` }}
                className="h-full bg-[var(--danger)]"
              />
              <div
                style={{ width: `${balance.blankPct}%` }}
                className="h-full bg-muted-foreground"
              />
            </div>
            <p className="text-sm text-foreground tabular-nums">
              Doğru: {totalCorrect} ({balance.correctPct.toFixed(0)}%) · Yanlış: {totalWrong} (
              {balance.wrongPct.toFixed(0)}%) · Boş: {totalBlank} ({balance.blankPct.toFixed(0)}%)
            </p>
            {analysis.durationMin !== null && (
              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                Süre · Kullanılan süre: {analysis.durationMin} dk
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="bg-[var(--app-surface)]">
        <CardHeader className="border-b border-[var(--app-soft-line)]">
          <CardTitle>
            <h2>Ders Karşılaştırması</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y divide-[var(--app-soft-line)]">
            {analysis.subjectRows.map((row) => (
              <li
                key={row.subjectId}
                className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-semibold text-foreground">{row.subjectName}</span>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm">
                  <span className="font-semibold text-foreground tabular-nums">
                    {row.net.toFixed(2)} net {trendArrow(row.net, row.previousNet)}{" "}
                    {row.previousNet !== null && (
                      <span className="font-normal text-muted-foreground">
                        (önceki: {row.previousNet.toFixed(2)})
                      </span>
                    )}
                  </span>
                  <span className="rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                    D:{row.correct} Y:{row.wrong} B:{row.blank}
                  </span>
                  {row.targetNet !== null && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Hedef: {row.targetNet.toFixed(2)}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {analysis.topicRows.length > 0 && (
        <Card className="bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle>
              <h2>Konu Isı Haritası</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-[var(--app-soft-line)]">
              {analysis.topicRows.map((row) => (
                <li
                  key={row.topicId}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 break-words">
                    <span className="text-xs text-muted-foreground">{row.subjectName} · </span>
                    <span className="font-medium text-foreground">{row.topicName}</span>
                  </span>
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    <strong className="text-foreground">
                      {row.normalizedPct !== null ? `%${row.normalizedPct.toFixed(0)}` : "—"}
                    </strong>{" "}
                    (D:{row.correctCount} Y:{row.wrongCount} B:{row.blankCount})
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card className="border-l-2 border-l-[var(--section-accent)] bg-[var(--app-surface)]">
        <CardHeader className="border-b border-[var(--app-soft-line)]">
          <CardTitle>
            <h2>Aksiyon Bloğu</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activeInsight ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-foreground">{activeInsight.title}</p>
              <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                {activeInsight.body}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Şu anda aktif bir içgörü yok.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
