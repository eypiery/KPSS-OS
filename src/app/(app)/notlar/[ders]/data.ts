import "server-only";
import { extractTitle, listTopicSlugs, readTopicMarkdown } from "@/lib/study-notes";
import { getSubjectLabel } from "../labels";

export type TopicListItem = {
  slug: string;
  title: string;
};

export type SubjectTopicsData = {
  subjectSlug: string;
  subjectLabel: string;
  topics: TopicListItem[];
};

/** Konu listesi: bir ders klasöründeki tüm .md dosyaları (dosya adı sırasıyla). */
export async function getSubjectTopicsData(subjectSlug: string): Promise<SubjectTopicsData | null> {
  const files = listTopicSlugs(subjectSlug);
  if (files.length === 0) return null;

  const topics: TopicListItem[] = files.map(({ slug }) => {
    const md = readTopicMarkdown(subjectSlug, slug);
    return { slug, title: md ? extractTitle(md, slug) : slug };
  });

  return {
    subjectSlug,
    subjectLabel: getSubjectLabel(subjectSlug),
    topics,
  };
}
