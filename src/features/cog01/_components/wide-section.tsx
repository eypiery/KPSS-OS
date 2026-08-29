import styles from "../cog01.module.css";
import type { WideSection as WideSectionType } from "../_lib/types";
import { LessonMap } from "./lesson-map";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

export function WideSection({ section }: { section: WideSectionType }) {
  return (
    // Normal belge akışı — bkz. SplitSection.
    <section id={section.id} className={styles.section}>
      <RevealGroup>
        <p className={styles.eyebrow}>{section.eyebrow}</p>
        <h2 className={styles.sectionTitle}>
          <Title fragments={section.title} />
        </h2>
        <LessonMap config={section.map} className={styles.wideMap} />
        <div className={styles.resultGrid}>
          {section.results.map((result) => (
            <div key={result}>{result}</div>
          ))}
        </div>
      </RevealGroup>
    </section>
  );
}
