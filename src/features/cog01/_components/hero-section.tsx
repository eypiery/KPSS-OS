import styles from "../cog01.module.css";
import type { HeroSection as HeroSectionType } from "../_lib/types";
import { LessonMap } from "./lesson-map";
import { RevealGroup } from "./reveal-group";
import { Title } from "./title";

/**
 * Hero = harita. Ayrı bir sağ panel yoktur: harita hero dikdörtgeninin
 * tamamını kaplar, başlık haritanın ÜZERİNDE durur. Okunabilirlik için
 * haritanın yalnız yazı tarafına yumuşak bir koyu scrim uygulanır — opak bir
 * kutu değil, harita altından görünmeye devam eder.
 *
 * Hero normal belge akışındadır (pin/scrub yok). Harita animasyonu, harita
 * boyandığı anda kendi kendine başlar ve scroll'dan bağımsız tamamlanır.
 */
export function HeroSection({ section }: { section: HeroSectionType }) {
  const [kicker, ...rest] = section.title;
  const display = rest.length > 0 ? rest : section.title;

  return (
    <section id={section.id} className={styles.hero}>
      <LessonMap config={section.map} className={styles.heroMap} />
      <div className={styles.heroScrim} aria-hidden="true" />
      <RevealGroup className={styles.heroCopy}>
        <p className={styles.eyebrow}>{section.eyebrow}</p>
        <h1 className={styles.heroTitle}>
          {rest.length > 0 && <span className={styles.heroTitleKicker}>{kicker.text}</span>}
          <span className={styles.heroTitleMain}>
            <Title fragments={display} />
          </span>
        </h1>
        <p className={styles.lead}>{section.lead}</p>
      </RevealGroup>
    </section>
  );
}
