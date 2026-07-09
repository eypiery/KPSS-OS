import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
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
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2">
        <h1 className="text-lg font-medium">{analysis.name}</h1>
        <Badge variant="outline">
          {EXAM_TYPE_LABELS[analysis.type as keyof typeof EXAM_TYPE_LABELS] ?? analysis.type}
        </Badge>
      </div>
      <span className="text-sm text-muted-foreground">{analysis.date}</span>

      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-6">
          <span className="text-5xl font-semibold tabular-nums">{analysis.totalNet.toFixed(2)}</span>
          <span className="text-sm text-muted-foreground">
            Toplam Net {analysis.previousTotalNet !== null && (
              <>
                {trendArrow(analysis.totalNet, analysis.previousTotalNet)} önceki: {analysis.previousTotalNet.toFixed(2)}
              </>
            )}
          </span>
          {netGap !== null ? (
            <span className="text-sm text-muted-foreground">
              Hedef net: {analysis.targetNetTotal!.toFixed(2)} · Açık: {netGap >= 0 ? "+" : ""}
              {netGap.toFixed(2)}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">Hedef net tanımlı değil.</span>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ders Karşılaştırması</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {analysis.subjectRows.map((row) => (
            <div key={row.subjectId} className="flex items-center justify-between border-b border-border pb-2 text-sm last:border-0">
              <span className="font-medium">{row.subjectName}</span>
              <span className="tabular-nums">
                {row.net.toFixed(2)} net {trendArrow(row.net, row.previousNet)}{" "}
                {row.previousNet !== null && `(önceki: ${row.previousNet.toFixed(2)})`}
              </span>
              <span className="tabular-nums text-muted-foreground">
                D:{row.correct} Y:{row.wrong} B:{row.blank}
              </span>
              {row.targetNet !== null && (
                <span className="tabular-nums text-muted-foreground">Hedef: {row.targetNet.toFixed(2)}</span>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Boş/Yanlış Dengesi</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm tabular-nums">
            Doğru: {totalCorrect} ({balance.correctPct.toFixed(0)}%) · Yanlış: {totalWrong} (
            {balance.wrongPct.toFixed(0)}%) · Boş: {totalBlank} ({balance.blankPct.toFixed(0)}%)
          </p>
        </CardContent>
      </Card>

      {analysis.durationMin !== null && (
        <Card>
          <CardHeader>
            <CardTitle>Süre</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm">Kullanılan süre: {analysis.durationMin} dk</p>
          </CardContent>
        </Card>
      )}

      {analysis.topicRows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Konu Isı Haritası</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            {analysis.topicRows.map((row) => (
              <div key={row.topicId} className="flex items-center justify-between text-sm">
                <span>
                  {row.subjectName} · {row.topicName}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {row.normalizedPct !== null ? `${row.normalizedPct.toFixed(0)}%` : "—"} (D:{row.correctCount} Y:
                  {row.wrongCount} B:{row.blankCount})
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Aksiyon Bloğu</CardTitle>
        </CardHeader>
        <CardContent>
          {activeInsight ? (
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">{activeInsight.title}</p>
              <p className="text-sm text-muted-foreground">{activeInsight.body}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Şu anda aktif bir içgörü yok.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
