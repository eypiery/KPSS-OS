import type { ContentCatalogSummaryDto } from "@kpss/contracts";
import { RUN_LENGTH, type RunScope } from "./engine/types";

/**
 * Kapsam yardımcıları — SAF ve ortam-bağımsız.
 *
 * Bu fonksiyonlar hem sunucu bileşenlerinde hem de istemci bileşeninde
 * kullanılır, bu yüzden `catalog.ts`ten (o `server-only`dir ve Content API
 * istemcisini içerir) AYRI durur. `server-only` işaretli bir modülü
 * istemciye sızdırmak derleme hatasıdır — tarayıcı QA'sında yakalandı.
 *
 * Katalog verisinin kendisi Content API'den gelir; burada yalnızca o
 * veriye bakılır, ağa çıkılmaz.
 */

export type GameCatalog = ContentCatalogSummaryDto;

/** Kapsamın kullanıcıya gösterilecek adı — yalnızca GÖSTERİM içindir. */
export function describeScope(catalog: GameCatalog | null, scope: RunScope): string {
  if (!catalog || scope.mode === "karisik") return "Karışık";

  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;

  return subject.topics.find((topic) => topic.slug === scope.topicSlug)?.title ?? subject.label;
}

/** Kapsamda kaç soru var? Başlat düğmesinin etkinliği buna bakar. */
export function countScopeItems(catalog: GameCatalog | null, scope: RunScope): number {
  if (!catalog) return 0;
  if (scope.mode === "karisik") return catalog.totalItems;

  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return 0;
  if (scope.mode === "ders") return subject.itemCount;

  return subject.topics.find((topic) => topic.slug === scope.topicSlug)?.itemCount ?? 0;
}

/** URL'den gelen kapsam yalnızca KATALOGDA gerçekten varsa kabul edilir. */
export function resolveScope(
  catalog: GameCatalog | null,
  subjectSlug: string | undefined,
  topicSlug: string | undefined,
): RunScope {
  const subject = catalog?.subjects.find((entry) => entry.slug === subjectSlug);
  if (!subject) return { mode: "karisik" };

  const topic = subject.topics.find((entry) => entry.slug === topicSlug);
  if (topic && topic.itemCount >= RUN_LENGTH) {
    return { mode: "konu", subjectSlug: subject.slug, topicSlug: topic.slug };
  }

  return { mode: "ders", subjectSlug: subject.slug };
}
