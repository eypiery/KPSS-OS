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
        "flex flex-col gap-4",
        isStudyWorkspace ? "notes-workspace py-6" : "p-6",
        !isStudyWorkspace && !isAtlasSubject && "mx-auto w-full max-w-5xl",
      )}
    >
      <ReadingProgress dersSlug={data.subjectSlug} konuSlug={data.topicSlug} />

      <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <Link href="/notlar" className="shrink-0 hover:underline">
          Çalışma Notlarım
        </Link>
        <span className="shrink-0">/</span>
        <Link href={`/notlar/${data.subjectSlug}`} className="shrink-0 hover:underline">
          {data.subjectLabel}
        </Link>
        <span className="shrink-0">/</span>
        <span className="min-w-0 truncate">{data.title}</span>
      </div>

      {isMat01 ? (
        <Mat01Experience content={parseMat01Content(data.markdown)} />
      ) : isMat02 ? (
        <Mat02Experience content={parseMat02Content(data.markdown)} />
      ) : richLesson ? (
        <>
          <LessonPage content={richLesson} />
          <details className="rounded-xl border border-border bg-card p-4">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              Tam Çalışma Notunu Gör (Ham Not, Workbook Kartları, tüm ayrıntılar)
            </summary>
            <div className="mt-4 border-t border-border pt-4">
              <MarkdownContent markdown={data.markdown} />
            </div>
          </details>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold">{data.title}</h1>
          <MarkdownContent markdown={data.markdown} />
        </>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        {data.prev ? (
          <Link
            href={`/notlar/${data.subjectSlug}/${data.prev.slug}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 shrink")}
          >
            <ChevronLeft className="size-4" />
            <span className="min-w-0 max-w-40 truncate sm:max-w-64">{data.prev.title}</span>
          </Link>
        ) : (
          <span />
        )}

        {data.next ? (
          <Link
            href={`/notlar/${data.subjectSlug}/${data.next.slug}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 shrink")}
          >
            <span className="min-w-0 max-w-40 truncate sm:max-w-64">{data.next.title}</span>
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
