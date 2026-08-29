import type { LessonContent } from "../types";
import { Hero } from "./hero";
import { TopicMap } from "./topic-map";
import { LessonSection } from "./lesson-section";
import { LessonProgress } from "./lesson-progress";
import { MiniSummary } from "./mini-summary";

/**
 * ÖĞRETMEN ANLATIMI akışı — infografik (paralel/eşit-ağırlıklı kutular)
 * DEĞİL. Sayfa dikey bir zincirdir: ilerleme çubuğu → Hero → kısa önizleme
 * → sıralı bölümler (her biri bir öncekinden doğar, farklı `pattern`lerle
 * anlatılır — bkz. `LessonSection`) → sayfa sonu özeti.
 */
export function LessonPage({ content }: { content: LessonContent }) {
  return (
    <div className="flex flex-col gap-2">
      <LessonProgress totalSections={content.sections.length} />
      <Hero hero={content.hero} />
      {content.overviewDiagram}
      <TopicMap titles={content.sections.map((s) => s.title)} />

      <div className="mt-2 flex flex-col">
        {content.sections.map((section, i) => (
          <LessonSection key={section.step} section={section} isLast={i === content.sections.length - 1} />
        ))}
      </div>

      <div className="mt-2">
        <MiniSummary points={content.finalSummary} />
      </div>
    </div>
  );
}
