import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getRaporlarIndexData } from "./data";

/** Bölüm 6.12/15.6 — Raporlar: türetilmiş rapor tiplerinin ters kronolojik listesi. */
export default async function RaporlarPage() {
  const data = await getRaporlarIndexData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="border-b border-[var(--app-line)] pb-7">
        <p className="app-eyebrow">Karar kayıtları</p>
        <h1 className="app-page-heading mt-3">Çalışma ritminin dönemsel hafızası.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Hafta, faz ve deneme kapanışlarını tek arşivde karşılaştır.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="border-t-2 border-t-[var(--spectrum-indigo)] bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle className="flex items-center justify-between gap-2">
              <h2>Haftalık Raporlar</h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {data.weeks.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.weeks.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted-foreground">Henüz haftalık rapor yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)]">
                {data.weeks.map((w) => (
                  <li key={w.isoWeek}>
                    <Link
                      href={`/analiz/rapor/hafta/${w.isoWeek}`}
                      className="flex min-h-11 items-center justify-between gap-2 px-4 py-2.5 text-sm font-medium text-foreground outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring tabular-nums"
                    >
                      <span>{w.isoWeek}</span>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="border-t-2 border-t-[var(--spectrum-cyan)] bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle className="flex items-center justify-between gap-2">
              <h2>Faz Raporları</h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {data.phases.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.phases.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted-foreground">Henüz faz raporu yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)]">
                {data.phases.map((p) => (
                  <li key={p.phase}>
                    <Link
                      href={`/analiz/rapor/faz/${p.phase}`}
                      className="flex min-h-11 items-center justify-between gap-2 px-4 py-2.5 text-sm outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground">{p.phase}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          Son gün: {p.lastDate}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="border-t-2 border-t-[var(--spectrum-blue)] bg-[var(--app-surface)]">
          <CardHeader className="border-b border-[var(--app-soft-line)]">
            <CardTitle className="flex items-center justify-between gap-2">
              <h2>Deneme Raporları</h2>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {data.exams.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.exams.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted-foreground">Henüz deneme kaydı yok.</p>
            ) : (
              <ul className="divide-y divide-[var(--app-soft-line)]">
                {data.exams.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/denemeler/${e.id}/analiz`}
                      className="flex min-h-11 items-center justify-between gap-2 px-4 py-2.5 text-sm outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                    >
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-foreground">{e.name}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">{e.date}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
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
