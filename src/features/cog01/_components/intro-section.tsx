import styles from "../cog01.module.css";
import type { IntroSection as IntroSectionType } from "../_lib/types";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

export function IntroSection({ section }: { section: IntroSectionType }) {
  return (
    <RevealGroup as="section" id={section.id} className={`${styles.section} ${styles.intro}`}>
      <p className={styles.eyebrow}>{section.eyebrow}</p>
      <h2 className={styles.sectionTitle}>
        <Title fragments={section.title} />
      </h2>
      <p className={styles.lead}>{section.paragraph}</p>
      <div className={styles.ruleCard}>
        <span className={styles.ruleLabel}>{section.rule.label}</span>
        {section.rule.text}
      </div>
    </RevealGroup>
  );
}
