import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getSubjectsData } from "./data";
import { ResumeBanner } from "./resume-banner";

/** Çalışma Notlarım — Ders Listesi (docs/content/ altındaki her klasör bir ders). */
export default async function NotlarPage() {
  const subjects = await getSubjectsData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="border-b border-[var(--app-line)] pb-7">
        <p className="app-eyebrow">Bilgi arşivi</p>
        <h1 className="app-page-heading mt-3">Çalıştığın bilginin canlı kütüphanesi.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Ders dünyalarına gir, kaldığın konudan devam et ve bilgiyi not duvarından çalışma deneyimine taşı.</p>
      </header>

      <ResumeBanner />

      {subjects.length === 0 ? (
        <p className="text-sm text-muted-foreground">Henüz içerik bulunamadı.</p>
      ) : (
        <div className="grid grid-cols-1 overflow-hidden border-y border-[var(--app-line)] sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject) => (
            <Link key={subject.slug} href={`/notlar/${subject.slug}`}>
              <Card size="sm" className="rounded-none bg-transparent py-5 ring-0 transition-all hover:bg-[color-mix(in_srgb,var(--spectrum-emerald)_9%,transparent)] sm:border-r sm:border-[var(--app-soft-line)]">
                <CardContent className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">{subject.label}</span>
                  <Badge variant="outline">{subject.topicCount} konu</Badge>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
