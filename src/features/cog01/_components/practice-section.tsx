import styles from "../cog01.module.css";
import type { PracticeSection as PracticeSectionType } from "../_lib/types";
import { MapTaskCard } from "./map-task";
import { MiniQuestion } from "./mini-question";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

export function PracticeSection({ section }: { section: PracticeSectionType }) {
  return (
    <RevealGroup as="section" id={section.id} className={`${styles.section} ${styles.practiceSection}`}>
      <p className={styles.eyebrow}>{section.eyebrow}</p>
      <h2 className={styles.sectionTitle}>
        <Title fragments={section.title} />
      </h2>
      <div className={styles.practiceGrid}>
        {section.questions.map((question) => (
          <MiniQuestion key={question.id} question={question} />
        ))}
      </div>
      <div className={styles.taskGrid}>
        {section.mapTasks.map((task) => (
          <MapTaskCard key={task.id} task={task} />
        ))}
      </div>
    </RevealGroup>
  );
}
