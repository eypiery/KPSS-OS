import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getSubjectTopicsData } from "./data";
import { SUBJECT_META } from "../subject-meta";
import { TopicListExplorer } from "./topic-list-explorer";

/** Konu Listesi — bir dersin tüm konu başlıkları, dosya sırasıyla. */
export default async function DersPage({ params }: { params: Promise<{ ders: string }> }) {
  const { ders } = await params;
  const data = await getSubjectTopicsData(ders);
  if (!data) notFound();

  return (
    <div className="app-page flex flex-col gap-6">
      <nav aria-label="Konum yolu" className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/notlar" className="link-action min-h-11 text-muted-foreground hover:text-foreground sm:min-h-8">
          Çalışma Notlarım
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="font-medium text-foreground">
          {data.subjectLabel}
        </span>
      </nav>

      <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="app-eyebrow">Ders Konu Dizini</p>
          <h1 className="app-page-heading mt-2">{data.subjectLabel}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {SUBJECT_META[data.subjectSlug]?.description ??
              "Konu başlıklarını sırayla incele ve kaldığın yerden devam et."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline" className="min-h-8 px-3 tabular-nums">
            {data.topics.length} konu
          </Badge>
          {data.topics[0] && (
            <Link
              href={`/notlar/${data.subjectSlug}/${data.topics[0].slug}`}
              data-primary-action="true"
              className={`${buttonVariants({ variant: "default", size: "default" })} min-h-11 sm:min-h-9`}
            >
              <span>İlk konuyu aç</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </header>

      <TopicListExplorer
        subjectSlug={data.subjectSlug}
        subjectLabel={data.subjectLabel}
        topics={data.topics}
      />
    </div>
  );
}
