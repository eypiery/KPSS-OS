import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getRaporlarIndexData } from "./data";

/** Bölüm 6.12/15.6 — Raporlar: türetilmiş rapor tiplerinin ters kronolojik listesi. */
export default async function RaporlarPage() {
  const data = await getRaporlarIndexData();

  return (
    <div className="app-page flex flex-col gap-6">
      <header className="border-b border-[var(--app-line)] pb-7"><p className="app-eyebrow">Karar kayıtları</p><h1 className="app-page-heading mt-3">Çalışma ritminin dönemsel hafızası.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Hafta, faz ve deneme kapanışlarını tek arşivde karşılaştır.</p></header>

      <Card className="border-t-2 border-[var(--spectrum-indigo)] bg-[var(--app-surface)] shadow-[var(--app-shadow)]">
        <CardHeader>
          <CardTitle>Haftalık Raporlar</CardTitle>
        </CardHeader>
        <CardContent>
          {data.weeks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz veri yok.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.weeks.map((w) => (
                <li key={w.isoWeek}>
                  <Link href={`/analiz/rapor/hafta/${w.isoWeek}`} className="text-sm underline">
                    {w.isoWeek}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="border-t-2 border-[var(--spectrum-cyan)] bg-[var(--app-surface)] shadow-[var(--app-shadow)]">
        <CardHeader>
          <CardTitle>Faz Raporları</CardTitle>
        </CardHeader>
        <CardContent>
          {data.phases.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz veri yok.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.phases.map((p) => (
                <li key={p.phase}>
                  <Link href={`/analiz/rapor/faz/${p.phase}`} className="text-sm underline">
                    {p.phase} (son gün: {p.lastDate})
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="border-t-2 border-[var(--spectrum-blue)] bg-[var(--app-surface)] shadow-[var(--app-shadow)]">
        <CardHeader>
          <CardTitle>Deneme Raporları</CardTitle>
        </CardHeader>
        <CardContent>
          {data.exams.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz deneme kaydı yok.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.exams.map((e) => (
                <li key={e.id}>
                  <Link href={`/denemeler/${e.id}/analiz`} className="text-sm underline">
                    {e.date} · {e.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
