import styles from "../cog01.module.css";
import type { SplitSection as SplitSectionType } from "../_lib/types";
import { LessonMap } from "./lesson-map";
import { MiniQuestion } from "./mini-question";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

export function SplitSection({ section }: { section: SplitSectionType }) {
  const gridClassName = [styles.split, section.reverse ? styles.reverse : ""]
    .filter(Boolean)
    .join(" ");

  return (
    /*
     * Normal belge akışı — pin/scrub yok. Metin kolonu viewport'a girdiğinde
     * kademeli olarak belirir; harita ise kendi öğretim animasyonunu boyandığı
     * anda başlatır ve scroll'dan bağımsız tamamlar.
     */
    <section id={section.id} className={styles.section}>
      <div className={gridClassName}>
        <RevealGroup>
          <p className={styles.eyebrow}>{section.eyebrow}</p>
          <h2 className={styles.sectionTitle}>
            <Title fragments={section.title} />
          </h2>

          {section.paragraph && <p className={styles.lead}>{section.paragraph}</p>}

          {section.facts && (
            <div className={styles.facts}>
              {section.facts.map((fact) => (
                <div key={fact.label} className={styles.factCard}>
                  <span className={styles.factLabel}>{fact.label}</span>
                  <strong className={styles.factValue}>
                    {fact.value.map((line, index) => (
                      <span key={line}>
                        {index > 0 && <br />}
                        {line}
                      </span>
                    ))}
                  </strong>
                </div>
              ))}
            </div>
          )}

          {section.bullets && (
            <ul className={styles.bulletList}>
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          )}

          {section.compactGroups && (
            <ul className={styles.compactList}>
              {section.compactGroups.map((group) => (
                <li key={group}>{group}</li>
              ))}
            </ul>
          )}

          {section.calculation && (
            <div className={styles.calculation}>
              {section.calculation.map((line) => (
                <span key={line.text}>
                  {line.text} <b>{line.emphasis}</b>
                </span>
              ))}
            </div>
          )}

          {section.flowText && <div className={styles.flowText}>{section.flowText}</div>}

          {section.rule && (
            <div className={styles.ruleCard}>
              <span className={styles.ruleLabel}>{section.rule.label}</span>
              {section.rule.text}
            </div>
          )}

          {section.question && <MiniQuestion question={section.question} />}
        </RevealGroup>
        <LessonMap config={section.map} />
      </div>
    </section>
  );
}
