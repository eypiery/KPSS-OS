import "server-only";
import { extractTitle, listTopicSlugs, readTopicMarkdown } from "@/lib/study-notes";
import { getSubjectLabel } from "../../labels";

export type AdjacentTopic = { slug: string; title: string } | null;

export type TopicPageData = {
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  title: string;
  markdown: string;
  prev: AdjacentTopic;
  next: AdjacentTopic;
};

/**
 * Konu sayfası verisi: markdown eksiksiz (bölüm filtrelemesi yok) + önceki/
 * sonraki konu — sıra dosya adı sırasından (Bölüm ders klasöründeki .md
 * dosya listesi), hardcode edilmiş bir konu dizisi yok.
 */
export async function getTopicPageData(subjectSlug: string, topicSlug: string): Promise<TopicPageData | null> {
  const markdown = readTopicMarkdown(subjectSlug, topicSlug);
  if (!markdown) return null;

  const files = listTopicSlugs(subjectSlug);
  const index = files.findIndex((f) => f.slug === topicSlug);
  if (index === -1) return null;

  const toAdjacent = (file: { slug: string } | undefined): AdjacentTopic => {
    if (!file) return null;
    const md = readTopicMarkdown(subjectSlug, file.slug);
    return { slug: file.slug, title: md ? extractTitle(md, file.slug) : file.slug };
  };

  return {
    subjectSlug,
    subjectLabel: getSubjectLabel(subjectSlug),
    topicSlug,
    title: extractTitle(markdown, topicSlug),
    // Başlık (# ...) sayfa header'ında ayrıca gösterildiği için gövdeden
    // bir kez çıkarılır — geri kalan içerik (## bölümleri) eksiksiz kalır.
    markdown: markdown.replace(/^#\s+.+\r?\n?/, ""),
    prev: toAdjacent(files[index - 1]),
    next: toAdjacent(files[index + 1]),
  };
}
