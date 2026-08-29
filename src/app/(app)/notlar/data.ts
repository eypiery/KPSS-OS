import "server-only";
import { listSubjectSlugs, listTopicSlugs } from "@/lib/study-notes";
import { getSubjectLabel, subjectSortIndex } from "./labels";

export type SubjectListItem = {
  slug: string;
  label: string;
  topicCount: number;
};

/** Ders listesi: docs/content/ altındaki klasörler + her birinin konu sayısı. */
export async function getSubjectsData(): Promise<SubjectListItem[]> {
  const subjects = listSubjectSlugs().map((s) => ({
    slug: s.slug,
    label: getSubjectLabel(s.slug),
    topicCount: listTopicSlugs(s.slug).length,
  }));

  return subjects.sort((a, b) => subjectSortIndex(a.slug) - subjectSortIndex(b.slug));
}
