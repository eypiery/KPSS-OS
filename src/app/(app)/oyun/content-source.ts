import "server-only";
import { listSubjectSlugs, listTopicSlugs } from "@/lib/study-notes";
import { getSubjectLabel, subjectSortIndex } from "../notlar/labels";
import { getRichLesson } from "../notlar/lesson/registry";
import { buildPool, filterByScope, type PlayableLesson } from "./engine/pool";
import type { ItemCandidate, RunScope } from "./engine/types";

/**
 * OYUN İÇERİK KAYNAĞI — mevcut ders altyapısının üzerine oturur.
 *
 * İki mevcut sözleşme AYNEN kullanılır, hiçbiri kopyalanmaz:
 *   1. `@/lib/study-notes` → `docs/content/` dizin taraması (ders/konu keşfi).
 *   2. `notlar/lesson/registry` → `getRichLesson(topicSlug)` (yapılandırılmış ders).
 *
 * Oyunun AYRI bir soru tablosu, AYRI bir içerik dosyası veya sabit kodlanmış
 * demo sorusu YOKTUR. Bir ders sayfası güncellenirse oyun havuzu bir sonraki
 * sunucu isteğinde kendiliğinden güncellenir.
 *
 * Burada `LessonContent` → `PlayableLesson` daraltması yapılır: `diagram`
 * gibi `ReactNode` alanları DIŞARIDA bırakılır. Bu, çekirdeğin (`engine/*`)
 * React'ten tamamen bağımsız ve Node ortamında test edilebilir kalmasını
 * sağlar; ayrıca istemciye JSX taşınmasını engeller.
 */

let cachedLessons: PlayableLesson[] | null = null;
let cachedPool: ItemCandidate[] | null = null;

function collectPlayableLessons(): PlayableLesson[] {
  const lessons: PlayableLesson[] = [];

  for (const subject of listSubjectSlugs()) {
    for (const topic of listTopicSlugs(subject.slug)) {
      const lesson = getRichLesson(topic.slug);
      if (!lesson) continue; // Henüz zengin sayfaya dönüşmemiş konu — atlanır.

      lessons.push({
        subjectSlug: subject.slug,
        subjectLabel: getSubjectLabel(subject.slug),
        topicSlug: topic.slug,
        topicTitle: lesson.hero.title,
        sections: lesson.sections.map((section) => ({
          step: section.step,
          title: section.title,
          rule: section.rule,
          challenge: section.miniChallenge
            ? { question: section.miniChallenge.question, answer: section.miniChallenge.answer }
            : null,
          whyWrong: section.misconception?.whyWrong ?? null,
        })),
      });
    }
  }

  return lessons.sort(
    (a, b) => subjectSortIndex(a.subjectSlug) - subjectSortIndex(b.subjectSlug) || a.topicSlug.localeCompare(b.topicSlug),
  );
}

/**
 * Süreç ömrü boyunca bir kez kurulur. Kaynak dosyalar derleme zamanında
 * sabittir (modül grafiği), bu yüzden yeniden hesaplamak saf israftır.
 */
export function getPlayableLessons(): PlayableLesson[] {
  cachedLessons ??= collectPlayableLessons();
  return cachedLessons;
}

export function getQuestionPool(): ItemCandidate[] {
  cachedPool ??= buildPool(getPlayableLessons());
  return cachedPool;
}

export type CatalogTopic = { slug: string; title: string; itemCount: number };
export type CatalogSubject = {
  slug: string;
  label: string;
  itemCount: number;
  topics: CatalogTopic[];
};
export type GameCatalog = { totalItems: number; subjects: CatalogSubject[] };

/**
 * Kapsam seçimi için gerçek sayılar. Sayılar HAVUZDAN gelir (ders sayısı
 * değil) — yani ekranda yazan "412 soru" gerçekten oynanabilir soru
 * sayısıdır, pazarlama rakamı değil.
 */
export function getCatalog(): GameCatalog {
  const pool = getQuestionPool();
  const lessons = getPlayableLessons();

  const bySubject = new Map<string, CatalogSubject>();

  for (const lesson of lessons) {
    const subject = bySubject.get(lesson.subjectSlug) ?? {
      slug: lesson.subjectSlug,
      label: lesson.subjectLabel,
      itemCount: 0,
      topics: [],
    };

    const itemCount = pool.filter((item) => item.topicSlug === lesson.topicSlug).length;
    if (itemCount > 0) {
      subject.topics.push({ slug: lesson.topicSlug, title: lesson.topicTitle, itemCount });
      subject.itemCount += itemCount;
    }

    bySubject.set(lesson.subjectSlug, subject);
  }

  const subjects = [...bySubject.values()]
    .filter((subject) => subject.itemCount > 0)
    .sort((a, b) => subjectSortIndex(a.slug) - subjectSortIndex(b.slug));

  return { totalItems: pool.length, subjects };
}

/** Bir kapsamın gerçekten kaç sorusu var? (Tur kurulmadan önceki denetim.) */
export function countScopeItems(scope: RunScope): number {
  return filterByScope(getQuestionPool(), scope).length;
}

/** Kapsamın kullanıcıya gösterilecek adı. */
export function describeScope(scope: RunScope): string {
  if (scope.mode === "karisik") return "Karışık";

  const catalog = getCatalog();
  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;

  const topic = subject.topics.find((entry) => entry.slug === scope.topicSlug);
  return topic ? topic.title : subject.label;
}
