import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDerslerData, type DersCard } from "./data";

/** Küçük satır-içi SVG çizgi grafiği — Bölüm 13.2'nin kapalı özel bileşen listesine yeni bir bileşen eklemez, yalnızca sayfa-yerel bir görüntüleme yardımcısıdır. */
function InlineSparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-xs text-muted-foreground">Yeterli veri yok.</span>;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${100 - ((v - min) / range) * 100}`)
    .join(" ");

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-8 w-24">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="3" className="text-primary" />
    </svg>
  );
}

function DersCardView({ ders }: { ders: DersCard }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{ders.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <span>
          İlerleme: {ders.completedTopics}/{ders.totalTopics} konu
        </span>
        <span>Toplam çözülen soru: {ders.totalQuestions}</span>
        <span>
          Doğruluk: {ders.accuracyOverall !== null ? `${ders.accuracyOverall.toFixed(0)}%` : "—"} (genel) ·{" "}
          {ders.accuracyLast14 !== null ? `${ders.accuracyLast14.toFixed(0)}%` : "—"} (son 14 gün)
        </span>
        <span>Açık yanlış: {ders.openWrongCount}</span>

        <div className="flex flex-wrap gap-1">
          {ders.weakTopics.slice(0, 3).map((name) => (
            <Badge key={name} variant="outline" className="text-xs">
              Zayıf: {name}
            </Badge>
          ))}
          {ders.strongTopics.slice(0, 3).map((name) => (
            <Badge key={name} variant="outline" className="text-xs">
              Güçlü: {name}
            </Badge>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Son 5 deneme net</span>
          <InlineSparkline values={ders.last5ExamNets} />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Günlük soru hacmi (14 gün)</span>
          <InlineSparkline values={ders.dailyVolume} />
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Ağırlık uyumu (kümülatif plan hedefine göre)</span>
          {ders.weightTargetSharePct !== null && ders.weightActualSharePct !== null ? (
            <span className="tabular-nums">
              Çalışma payı: {ders.weightActualSharePct.toFixed(1)}% · Plan hedefi:{" "}
              {ders.weightTargetSharePct.toFixed(1)}%
            </span>
          ) : (
            <span className="text-muted-foreground">Henüz veri yok.</span>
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
      <header className="border-b border-[var(--app-line)] pb-7"><p className="app-eyebrow">Stratejik analiz</p><h1 className="app-page-heading mt-3">Derslerin sağlık haritası.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Çalışma hacmi, doğruluk ve güncellik sinyallerini birlikte değerlendir.</p></header>
      {dersler.length === 0 ? (
        <p className="text-sm text-muted-foreground">Henüz veri yok.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dersler.map((ders) => (
            <DersCardView key={ders.id} ders={ders} />
          ))}
        </div>
      )}
    </div>
  );
}
