import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AccuracyComparisonChart,
  DailyVolumeChart,
  ExamNetTrendChart,
  MistakeReasonPieChart,
  StudyHeatmap,
  WeightComplianceChart,
} from "./dynamic-charts";
import { getIstatistikData } from "./data";

/** Sunum-katmanı yardımcıları — Bölüm 6.11 "her grafiğin altında tek satır otomatik yorum". Hiçbir iş kuralı/eşik içermez, yalnızca zaten hesaplanmış veriden basit betimleyici istatistik (toplam/ortalama/en yüksek) üretir. */
function examNetTrendComment(count: number): string {
  return count === 0 ? "Henüz deneme kaydı yok." : `Toplam ${count} deneme ders-sonucu kaydedildi.`;
}

function dailyVolumeComment(rows: { date: string; [k: string]: string | number }[]): string {
  // Bu grafik `program_days` tarih omurgasına oturur (Bölüm 6.3 "82 günlük
  // ısı haritası" ile tutarlı, boş günler de sıfır olarak görünsün diye) —
  // `rows.length === 0` gerçekte "henüz program günü yok" demektir, "hiç
  // soru çözülmedi" değil (QA #6: program başlamadan önce bu ikisi
  // birbirinden ayrı şeylerdi, aynı yanlışa `heatmapComment` düşmüyordu).
  if (rows.length === 0) return "Henüz program günü yok.";
  const total = rows.reduce(
    (sum, row) =>
      sum + Object.entries(row).reduce((s, [k, v]) => (k === "date" ? s : s + Number(v)), 0),
    0,
  );
  const avg = total / rows.length;
  return `Programın başından bugüne günlük ortalama ${avg.toFixed(1)} soru çözüldü.`;
}

function accuracyComparisonComment(
  data: { subjectId: string; last14Pct: number | null; previous14Pct: number | null }[],
  nameById: Map<string, string>,
): string {
  const deltas = data
    .filter((d) => d.last14Pct !== null && d.previous14Pct !== null)
    .map((d) => ({ id: d.subjectId, delta: d.last14Pct! - d.previous14Pct! }));
  if (deltas.length > 0) {
    const top = deltas.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
    const sign = top.delta > 0 ? "+" : "";
    return `En çok değişen ders: ${nameById.get(top.id) ?? "Ders"} (${sign}${top.delta.toFixed(1)} puan).`;
  }
  // QA #6: grafik "Son 14 gün" verisi olan her dersi çizer (karşılaştırma
  // çifti aranmaz) — alttaki metin önceden bunu görmezden gelip her zaman
  // "hiçbir veri yok" diyordu, görünen çubukla çelişiyordu. `some(...)` ile
  // grafiğin ZATEN gösterdiği durumu (tek pencerelik kısmi veri) doğru anlat.
  const hasPartialData = data.some((d) => d.last14Pct !== null);
  return hasPartialData
    ? "Son 14 gün verisi var; karşılaştırma için önceki 14 günün de dolması gerekiyor."
    : "Karşılaştırma için yeterli veri yok (son 28 gün gerekir).";
}

function heatmapComment(data: { date: string; questionCount: number }[]): string {
  if (data.length === 0) return "Henüz program günü yok.";
  const emptyDays = data.filter((d) => d.questionCount === 0).length;
  return `${data.length} günün ${emptyDays}'inde hiç soru çözülmedi.`;
}

function mistakeReasonComment(data: { reason: string; count: number }[]): string {
  if (data.length === 0) return "Henüz yanlış kaydı yok.";
  const top = data.reduce((a, b) => (b.count > a.count ? b : a));
  return `En sık hata nedeni: ${top.reason} (${top.count} kayıt).`;
}

function weightComplianceComment(
  data: { subjectId: string; targetSharePct: number | null; actualSharePct: number | null }[],
  nameById: Map<string, string>,
): string {
  const deviations = data
    .filter((d) => d.targetSharePct !== null && d.actualSharePct !== null)
    .map((d) => ({ id: d.subjectId, deviation: d.actualSharePct! - d.targetSharePct! }));
  if (deviations.length === 0) return "Henüz yeterli plan/çalışma verisi yok.";
  const top = deviations.reduce((a, b) => (Math.abs(b.deviation) > Math.abs(a.deviation) ? b : a));
  const sign = top.deviation > 0 ? "+" : "";
  return `En çok sapan ders: ${nameById.get(top.id) ?? "Ders"} (${sign}${top.deviation.toFixed(1)} puan).`;
}

/** Bölüm 6.11/15.6 — İstatistik: 6 grafik, ikili kolon; her grafiğin altında tek satır otomatik yorum. */
export default async function IstatistikPage() {
  const data = await getIstatistikData();
  const nameById = new Map(data.subjects.map((s) => [s.id, s.name]));

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="border-b border-[var(--app-line)] pb-7">
        <p className="app-eyebrow">Stratejik analiz</p>
        <h1 className="app-page-heading mt-3">Veri, sıradaki kararı netleştirsin.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Trendleri, yoğunluğu ve hata örüntülerini aynı karar yüzeyinde oku.
        </p>
      </header>
      {data.subjects.length === 0 ? (
        <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-medium text-foreground">Henüz istatistik oluşturacak veri yok.</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Soru ve deneme kayıtları biriktikçe altı karar grafiği otomatik oluşur.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-t-2 border-t-[var(--chart-1)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Deneme Net Trendi</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <ExamNetTrendChart data={data.examNetTrend} subjects={data.subjects} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {examNetTrendComment(data.examNetTrend.length)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-[var(--spectrum-cyan)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Günlük Soru Hacmi</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <DailyVolumeChart data={data.dailyVolume} subjects={data.subjects} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {dailyVolumeComment(data.dailyVolume)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-[var(--chart-5)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Ders Doğruluk Karşılaştırma (son 14 vs önceki 14)</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <AccuracyComparisonChart data={data.accuracyComparison} subjects={data.subjects} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {accuracyComparisonComment(data.accuracyComparison, nameById)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-[var(--chart-2)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Çalışma Isı Takvimi</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <StudyHeatmap data={data.heatmap} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {heatmapComment(data.heatmap)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-[var(--chart-4)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Hata Nedeni Dağılımı</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <MistakeReasonPieChart data={data.mistakeReasons} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {mistakeReasonComment(data.mistakeReasons)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-[var(--chart-3)] bg-[var(--app-surface)]">
            <CardHeader className="border-b border-[var(--app-soft-line)]">
              <CardTitle>
                <h2>Ağırlık Uyumu (plan-kümülatife karşı)</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <WeightComplianceChart data={data.weightCompliance} subjects={data.subjects} />
              <p className="border-t border-[var(--app-soft-line)] pt-2.5 text-xs text-muted-foreground tabular-nums">
                {weightComplianceComment(data.weightCompliance, nameById)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
