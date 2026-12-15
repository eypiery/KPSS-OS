import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getSubjectsData } from "./data";
import { ResumeBanner } from "./resume-banner";
import { SUBJECT_META } from "./subject-meta";

/** Çalışma Notlarım — Ders Listesi (docs/content/ altındaki her klasör bir ders). */
export default async function NotlarPage() {
  const subjects = await getSubjectsData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-5 border-b border-[var(--app-line)] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="app-eyebrow">Çalışma Notlarım · Bilgi Arşivi</p>
          <h1 className="app-page-heading mt-2.5">Çalıştığın bilginin canlı kütüphanesi.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Ders dünyalarına gir, kaldığın konudan devam et ve bilgiyi not duvarından çalışma deneyimine taşı.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-6 rounded-xl bg-card px-5 py-3.5 ring-1 ring-[var(--app-soft-line)]">
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Toplam ders</span>
            <strong className="font-heading text-xl font-semibold text-foreground tabular-nums">
              {subjects.length}
            </strong>
          </div>
          <span className="h-8 w-px bg-[var(--app-soft-line)]" aria-hidden="true" />
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Toplam konu</span>
            <strong className="font-heading text-xl font-semibold text-foreground tabular-nums">
              {subjects.reduce((total, subject) => total + subject.topicCount, 0)}
            </strong>
          </div>
        </div>
      </header>

      <ResumeBanner />

      {subjects.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-xl bg-card p-6 ring-1 ring-[var(--app-soft-line)]">
          <BookOpen className="size-5 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-base font-semibold text-foreground">Henüz içerik bulunamadı</h2>
          <p className="text-sm text-muted-foreground">
            Ders klasörleri eklendiğinde çalışma notları burada listelenecektir.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject, index) => {
            const meta = SUBJECT_META[subject.slug];
            return (
              <Link
                key={subject.slug}
                href={`/notlar/${subject.slug}`}
                data-primary-action={index === 0 ? "true" : undefined}
                className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Card className="h-full justify-between gap-4 border-t-2 border-t-[var(--section-accent)] bg-card p-5 ring-1 ring-[var(--app-soft-line)] transition-colors hover:bg-[var(--app-surface-strong)] hover:ring-[var(--section-accent)]">
                  <CardContent className="flex flex-col gap-3 px-0">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-heading text-lg font-semibold text-foreground">
                        {subject.label}
                      </span>
                      <Badge variant="outline" className="shrink-0 tabular-nums">
                        {subject.topicCount} konu
                      </Badge>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {meta?.description ?? "Ders konularını ve aktif çalışma notlarını sırayla incele."}
                    </p>
                  </CardContent>

                  <div className="flex items-center justify-between border-t border-[var(--app-soft-line)] pt-3 text-xs font-semibold text-foreground">
                    <span className="text-muted-foreground">{meta?.scopeLabel ?? "Çalışma Notu"}</span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--section-accent)]">
                      Konuları aç
                      <ArrowRight
                        className="size-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
