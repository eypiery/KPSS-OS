import styles from "../cog01.module.css";
import type { CompareSection as CompareSectionType } from "../_lib/types";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

export function CompareSection({ section }: { section: CompareSectionType }) {
  return (
    <RevealGroup as="section" id={section.id} className={styles.section}>
      <p className={styles.eyebrow}>{section.eyebrow}</p>
      <h2 className={styles.sectionTitle}>
        <Title fragments={section.title} />
      </h2>
      <div className={styles.compareGrid}>
        {section.items.map((item) => (
          <div key={item.term}>
            <b>{item.term}</b>
            <span>{item.description}</span>
          </div>
        ))}
      </div>
    </RevealGroup>
  );
}
