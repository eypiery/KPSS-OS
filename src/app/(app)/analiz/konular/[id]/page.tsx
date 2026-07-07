import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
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
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">
            {konu.subjectName} · {konu.name}
          </h1>
          <Badge variant="outline">Hakimiyet: {konu.masteryScore}</Badge>
        </div>
        <CompleteTopicButton topicId={konu.id} isCompleted={konu.isCompleted} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hakimiyet Bileşen Dökümü</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1 text-sm">
          {konu.masteryComponents ? (
            <>
              <span>Doğruluk (son 50 soru): {konu.masteryComponents.accuracy.toFixed(0)}%</span>
              <span>SR seviyesi: {konu.masteryComponents.srLevel}</span>
              <span>
                Deneme bileşeni:{" "}
                {konu.masteryComponents.exam !== null ? `${konu.masteryComponents.exam.toFixed(0)}%` : "Veri yok"}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">Henüz hesaplanmadı (Nightly Cron gece hesaplar).</span>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Yanlış Kayıtları</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {konu.wrongAnswers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Kayıt yok.</p>
          ) : (
            konu.wrongAnswers.map((wa) => (
              <div key={wa.id} className="flex flex-col gap-1 border-b border-border pb-2 text-sm last:border-0">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    {MISTAKE_REASON_LABELS[wa.mistakeReason as keyof typeof MISTAKE_REASON_LABELS] ?? wa.mistakeReason}
                  </Badge>
                  <Badge variant={wa.status === "cozuldu" ? "default" : "outline"}>
                    {STATUS_LABELS[wa.status as keyof typeof STATUS_LABELS] ?? wa.status}
                  </Badge>
                </div>
                <span className="text-muted-foreground">{wa.correctReasoning}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>SR Geçmişi</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {konu.srReviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz tekrar yapılmadı.</p>
          ) : (
            konu.srReviews.map((review) => (
              <div key={review.id} className="flex items-center justify-between text-sm">
                <span>{REVIEW_RESULT_LABELS[review.result] ?? review.result}</span>
                <span className="tabular-nums text-muted-foreground">
                  {review.stepBefore} → {review.stepAfter}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
