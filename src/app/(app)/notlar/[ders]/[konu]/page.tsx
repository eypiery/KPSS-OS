import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getTopicPageData } from "./data";
import { MarkdownContent } from "./markdown-content";
import { ReadingProgress } from "./reading-progress";
import { getRichLesson } from "../../lesson/registry";
import { LessonPage } from "../../lesson/components/lesson-page";
import { Mat01Experience } from "../../lesson/components/mat01-experience";
import { Mat02Experience } from "../../lesson/components/mat02-experience";
import { Trk01Experience } from "../../lesson/components/trk01-experience";
import { Trk02Experience } from "../../lesson/components/trk02-experience";
import { Trk03Experience } from "../../lesson/components/trk03-experience";
import { Trk04Experience } from "../../lesson/components/trk04-experience";
import { MAT01_NOTES_SLUG, parseMat01Content } from "../../lesson/mat01-data";
import { MAT02_NOTES_SLUG, parseMat02Content } from "../../lesson/mat02-data";
import { TRK01_NOTES_SLUG, parseTrk01Content } from "../../lesson/trk01-data";
import { TRK02_NOTES_SLUG, parseTrk02Content } from "../../lesson/trk02-data";
import { TRK03_NOTES_SLUG, parseTrk03Content } from "../../lesson/trk03-data";
import { TRK04_NOTES_SLUG, parseTrk04Content } from "../../lesson/trk04-data";
import { COG01_NOTES_SLUG, Cog01Experience, cog01Content } from "@/features/cog01";

/** Konu Sayfası — markdown eksiksiz render + önceki/sonraki gezinme. */
export default async function KonuPage({
  params,
}: {
  params: Promise<{ ders: string; konu: string }>;
}) {
  const { ders, konu } = await params;
  const data = await getTopicPageData(ders, konu);
  if (!data) notFound();

  /*
   * COG-01 ÖZEL DURUMU.
   */
  if (data.topicSlug === COG01_NOTES_SLUG) {
    return <Cog01Experience content={cog01Content} />;
  }

  /*
   * TRK-01 ÖZEL DURUMU — tam ekran ders modu.
   */
  if (data.topicSlug === TRK01_NOTES_SLUG) {
    return (
      <>
        <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />
        <Trk01Experience
          content={parseTrk01Content(data.markdown)}
          subjectHref={`/notlar/${data.subjectSlug}`}
          subjectLabel={data.subjectLabel}
          next={data.next ? { href: `/notlar/${data.subjectSlug}/${data.next.slug}`, title: data.next.title } : null}
        />
      </>
    );
  }

  /*
   * TRK-02 ÖZEL DURUMU — tam ekran ders modu.
   */
  if (data.topicSlug === TRK02_NOTES_SLUG) {
    return (
      <>
        <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />
        <Trk02Experience
          content={parseTrk02Content(data.markdown)}
          subjectHref={`/notlar/${data.subjectSlug}`}
          subjectLabel={data.subjectLabel}
          next={data.next ? { href: `/notlar/${data.subjectSlug}/${data.next.slug}`, title: data.next.title } : null}
        />
      </>
    );
  }

  /*
   * TRK-03 ÖZEL DURUMU — tam ekran ders modu.
   */
  if (data.topicSlug === TRK03_NOTES_SLUG) {
    return (
      <>
        <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />
        <Trk03Experience
          content={parseTrk03Content(data.markdown)}
          subjectHref={`/notlar/${data.subjectSlug}`}
          subjectLabel={data.subjectLabel}
          next={data.next ? { href: `/notlar/${data.subjectSlug}/${data.next.slug}`, title: data.next.title } : null}
        />
      </>
    );
  }

  /*
   * TRK-04 ÖZEL DURUMU — tam ekran ders modu.
   */
  if (data.topicSlug === TRK04_NOTES_SLUG) {
    return (
      <>
        <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />
        <Trk04Experience
          content={parseTrk04Content(data.markdown)}
          subjectHref={`/notlar/${data.subjectSlug}`}
          subjectLabel={data.subjectLabel}
          next={data.next ? { href: `/notlar/${data.subjectSlug}/${data.next.slug}`, title: data.next.title } : null}
        />
      </>
    );
  }

  const richLesson = getRichLesson(data.topicSlug);
  const isMat01 = data.topicSlug === MAT01_NOTES_SLUG;
  const isMat02 = data.topicSlug === MAT02_NOTES_SLUG;
  const isAtlasSubject = data.subjectSlug === "tarih" || data.subjectSlug === "cografya";
  const isStudyWorkspace = isMat01 || isMat02;

  return (
    <div
      className={cn(
        "flex flex-col gap-5",
        isStudyWorkspace ? "notes-workspace py-5 pb-24 md:py-8" : "px-4 py-5 pb-24 sm:px-6 md:py-8",
        !isStudyWorkspace && !isAtlasSubject && "mx-auto w-full max-w-5xl",
      )}
    >
      <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />

      <nav aria-label="Konum yolu" className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/notlar" className="link-action min-h-11 shrink-0 text-muted-foreground hover:text-foreground sm:min-h-8">
          Çalışma Notlarım
        </Link>
        <span className="shrink-0" aria-hidden="true">/</span>
        <Link href={`/notlar/${data.subjectSlug}`} className="link-action min-h-11 shrink-0 text-muted-foreground hover:text-foreground sm:min-h-8">
          {data.subjectLabel}
        </Link>
        <span className="shrink-0" aria-hidden="true">/</span>
        <span aria-current="page" className="min-w-0 truncate font-medium text-foreground">
          {data.title}
        </span>
      </nav>

      {isMat01 ? (
        <Mat01Experience content={parseMat01Content(data.markdown)} />
      ) : isMat02 ? (
        <Mat02Experience content={parseMat02Content(data.markdown)} />
      ) : richLesson ? (
        <>
          <LessonPage content={richLesson} />
          <details className="rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)]">
            <summary className="flex min-h-11 cursor-pointer items-center rounded-lg px-1 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              Tam Çalışma Notunu Gör (Ham Not, Workbook Kartları, tüm ayrıntılar)
            </summary>
            <div className="mt-4 border-t border-[var(--app-soft-line)] pt-4">
              <MarkdownContent markdown={data.markdown} />
            </div>
          </details>
        </>
      ) : (
        <article className="flex flex-col gap-6">
          <header className="border-b border-[var(--app-line)] pb-5">
            <p className="app-eyebrow">{data.subjectLabel}</p>
            <h1 className="app-page-heading mt-2">{data.title}</h1>
          </header>
          <div className="rounded-xl bg-card p-5 ring-1 ring-[var(--app-soft-line)] sm:p-8">
            <div className="max-w-[72ch]">
              <MarkdownContent markdown={data.markdown} />
            </div>
          </div>
        </article>
      )}

      <nav aria-label="Konu geçişi" className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--app-line)] pt-5">
        {data.prev ? (
          <Link
            href={`/notlar/${data.subjectSlug}/${data.prev.slug}`}
            className={cn(buttonVariants({ variant: "outline", size: "default" }), "min-h-11 min-w-0 max-w-full shrink sm:min-h-10")}
          >
            <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 max-w-44 truncate sm:max-w-72">{data.prev.title}</span>
          </Link>
        ) : (
          <span />
        )}

        {data.next ? (
          <Link
            href={`/notlar/${data.subjectSlug}/${data.next.slug}`}
            data-primary-action="true"
            className={cn(buttonVariants({ variant: "outline", size: "default" }), "min-h-11 min-w-0 max-w-full shrink sm:min-h-10")}
          >
            <span className="min-w-0 max-w-44 truncate sm:max-w-72">{data.next.title}</span>
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
