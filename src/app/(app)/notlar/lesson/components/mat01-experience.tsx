"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CircleHelp,
  RotateCcw,
  Sigma,
  Target,
  TriangleAlert,
} from "lucide-react";
import type { Mat01Content, Mat01RuleGroup, Mat01StudySection } from "../mat01-data";
import {
  STORY_MOTION_THEMES,
  calculateSceneWeight,
  calculateStoryPosition,
  getRevealDelay,
  interpolateStoryTheme,
} from "../mat01-motion";
import type { StoryScene } from "../mat01-motion";
import styles from "./mat01-experience.module.css";

type Mat01ExperienceProps = {
  content: Mat01Content;
};

type SectionId = "overview" | "sets" | "parity" | "primes" | "sequences" | "factorial" | "traps" | "workbook" | "summary";
type ParityMode = "sum" | "multiply" | "power";

const SECTION_NAV: Array<{ id: SectionId; label: string }> = [
  { id: "overview", label: "Başlangıç" },
  { id: "sets", label: "Sayı kümeleri" },
  { id: "parity", label: "Teklik-çiftlik" },
  { id: "primes", label: "Asallık" },
  { id: "sequences", label: "Ardışık sayılar" },
  { id: "factorial", label: "Faktöriyel" },
  { id: "traps", label: "Hata önleme" },
  { id: "workbook", label: "Workbook" },
  { id: "summary", label: "Özet" },
];

const PARITY_MODES: Array<{ id: ParityMode; label: string }> = [
  { id: "sum", label: "Toplam / fark" },
  { id: "multiply", label: "Çarpım" },
  { id: "power", label: "Kuvvet" },
];

const STORY_SCENES: Array<{ id: StoryScene; label: string; target: string }> = [
  { id: "sets", label: "Sayı kümeleri", target: "mat01-sets" },
  { id: "parity", label: "Tek / çift", target: "mat01-parity" },
  { id: "prime", label: "Asallık", target: "mat01-primes" },
  { id: "coprime", label: "Aralarında asal", target: "mat01-coprime" },
  { id: "sequences", label: "Ardışık sayılar", target: "mat01-sequences" },
  { id: "factorial", label: "Faktöriyel", target: "mat01-factorial" },
];

const STORY_CHAPTERS: Record<StoryScene, SectionId> = {
  sets: "sets",
  parity: "parity",
  prime: "primes",
  coprime: "primes",
  sequences: "sequences",
  factorial: "factorial",
};

function getGroup(content: Mat01Content, key: Mat01RuleGroup["key"]): Mat01RuleGroup {
  const group = content.ruleGroups.find((item) => item.key === key);
  if (!group) throw new Error(`MAT-01 kural grubu bulunamadı: ${key}`);
  return group;
}

function getStudySection(content: Mat01Content, index: number): Mat01StudySection {
  const section = content.studySections[index];
  if (!section) throw new Error(`MAT-01 çalışma bölümü bulunamadı: ${index + 1}`);
  return section;
}

function splitDefinition(statement: string): { term: string; definition: string } {
  const delimiter = statement.indexOf(":");
  if (delimiter === -1) return { term: "Kural", definition: statement };
  return {
    term: statement.slice(0, delimiter).trim(),
    definition: statement.slice(delimiter + 1).trim(),
  };
}

function getRevealStyle(order: number): CSSProperties {
  return { "--mat-reveal-delay": getRevealDelay(order) } as CSSProperties;
}

function SectionHeader({
  index,
  eyebrow,
  title,
  intro,
  revealOrder,
}: {
  index: string;
  eyebrow: string;
  title: string;
  intro: string;
  revealOrder?: number;
}) {
  return (
    <header className={styles.sectionHeader}>
      <div
        className={styles.sectionIndex}
        aria-hidden="true"
        data-mat01-reveal={revealOrder === undefined ? undefined : ""}
        style={revealOrder === undefined ? undefined : getRevealStyle(revealOrder)}
      >{index}</div>
      <div
        data-mat01-reveal={revealOrder === undefined ? undefined : ""}
        style={revealOrder === undefined ? undefined : getRevealStyle(revealOrder + 1)}
      >
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>
    </header>
  );
}

function StudyMargin({ section }: { section: Mat01StudySection }) {
  return (
    <aside className={styles.studyMargin} aria-label={`${section.title} çalışma notu`}>
      <span>Çalışma notu / {String(section.index).padStart(2, "0")}</span>
      <h3>{section.title}</h3>
      <ul>
        {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
      </ul>
    </aside>
  );
}

function StoryStep({
  id,
  scene,
  index,
  eyebrow,
  title,
  intro,
  active,
  children,
}: {
  id: string;
  scene: StoryScene;
  index: number;
  eyebrow: string;
  title: string;
  intro: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <article
      id={id}
      data-mat01-story-step={scene}
      className={`${styles.storyStep} ${active ? styles.activeStoryStep : ""}`}
      aria-current={active ? "step" : undefined}
    >
      <header>
        <span>{String(index).padStart(2, "0")}</span>
        <div>
          <small>{eyebrow}</small>
          <h3>{title}</h3>
          <p>{intro}</p>
        </div>
      </header>
      <div className={styles.storyStepBody}>{children}</div>
    </article>
  );
}

function StoryStage({
  activeScene,
  parityMode,
  primeNumbers,
}: {
  activeScene: StoryScene;
  parityMode: ParityMode;
  primeNumbers: string[];
}) {
  const activeIndex = STORY_SCENES.findIndex((scene) => scene.id === activeScene);
  const activeLabel = STORY_SCENES[activeIndex]?.label ?? STORY_SCENES[0].label;

  return (
    <aside className={styles.storyStage} aria-label={`Aktif kavram: ${activeLabel}`} data-active-scene={activeScene}>
      <div className={styles.storyStageHeader}>
        <span>Aktif kavram</span>
        <strong>{activeLabel}</strong>
        <i>{String(activeIndex + 1).padStart(2, "0")} / {String(STORY_SCENES.length).padStart(2, "0")}</i>
      </div>

      <div className={styles.storyCanvas} aria-hidden="true">
        <div data-story-visual="sets" className={`${styles.storyVisual} ${styles.setsVisual} ${activeScene === "sets" ? styles.activeStoryVisual : ""}`}>
          <div className={styles.setRingR}><span>R</span></div>
          <div className={styles.setRingQ}><span>Q</span></div>
          <div className={styles.setRingZ}><span>Z</span></div>
          <div className={styles.setRingN}><span>N</span><small>0 · 1 · 2 · 3 · …</small></div>
        </div>

        <div data-story-visual="parity" className={`${styles.storyVisual} ${styles.parityVisual} ${activeScene === "parity" ? styles.activeStoryVisual : ""}`} data-mode={parityMode}>
          <div><span>TEK</span><strong>2k+1</strong><small>… −3 · −1 · 1 · 3 …</small></div>
          <i aria-hidden="true" />
          <div><span>ÇİFT</span><strong>2k</strong><small>… −2 · 0 · 2 · 4 …</small></div>
          <b>{PARITY_MODES.find((mode) => mode.id === parityMode)?.label}</b>
        </div>

        <div data-story-visual="prime" className={`${styles.storyVisual} ${styles.primeVisual} ${activeScene === "prime" ? styles.activeStoryVisual : ""}`}>
          <div className={styles.primeOne}>1<small>asal değil</small></div>
          <div className={styles.primeNumberField}>
            {primeNumbers.map((number, index) => <span key={number} style={{ "--prime-order": index } as CSSProperties}>{number}</span>)}
          </div>
          <strong>2</strong>
          <small>en küçük asal · tek çift asal</small>
        </div>

        <div data-story-visual="coprime" className={`${styles.storyVisual} ${styles.coprimeVisual} ${activeScene === "coprime" ? styles.activeStoryVisual : ""}`}>
          <div><strong>4</strong></div>
          <span><i />EBOB = 1<i /></span>
          <div><strong>9</strong></div>
          <p>Aralarında asal</p>
        </div>

        <div data-story-visual="sequences" className={`${styles.storyVisual} ${styles.sequenceVisual} ${activeScene === "sequences" ? styles.activeStoryVisual : ""}`}>
          <div><span>n</span></div><i /><div><span>n+1</span></div><i /><div><span>n+2</span></div>
          <p>n · n+1 · n+2 · …</p>
        </div>

        <div data-story-visual="factorial" className={`${styles.storyVisual} ${styles.factorialVisual} ${activeScene === "factorial" ? styles.activeStoryVisual : ""}`}>
          <strong>n!</strong>
          <div><span>1</span><i>×</i><span>2</span><i>×</i><span>…</span><i>×</i><span>n</span></div>
          <p>0! = 1 &nbsp;·&nbsp; 1! = 1</p>
        </div>
      </div>

      <nav className={styles.storyRail} aria-label="Kavram sahneleri">
        {STORY_SCENES.map((scene, index) => (
          <a
            key={scene.id}
            href={`#${scene.target}`}
            className={scene.id === activeScene ? styles.activeStoryRailItem : undefined}
            aria-current={scene.id === activeScene ? "step" : undefined}
          >
            <span>{String(index + 1).padStart(2, "0")}</span>
            {scene.label}
          </a>
        ))}
      </nav>
    </aside>
  );
}

export function Mat01Experience({ content }: Mat01ExperienceProps) {
  const experienceRef = useRef<HTMLElement>(null);
  const storySectionRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState<SectionId>("overview");
  const [activeStory, setActiveStory] = useState<StoryScene>("sets");
  const [scrollProgress, setScrollProgress] = useState(0);
  const [parityMode, setParityMode] = useState<ParityMode>("sum");
  const [workbookIndex, setWorkbookIndex] = useState(0);
  const [isAnswerVisible, setIsAnswerVisible] = useState(false);
  const [masteredCards, setMasteredCards] = useState<Set<number>>(() => new Set());

  const sets = getGroup(content, "sets");
  const parity = getGroup(content, "parity");
  const primes = getGroup(content, "primes");
  const sequences = getGroup(content, "sequences");
  const factorial = getGroup(content, "factorial");
  const primeNumbers = primes.statements[2]?.match(/\d+/g) ?? [];
  const currentWorkbook = content.workbook[workbookIndex];
  if (!currentWorkbook) throw new Error(`MAT-01 workbook kartı bulunamadı: ${workbookIndex + 1}`);

  const parityStatements = useMemo(() => {
    if (parityMode === "sum") return parity.statements.slice(0, 3);
    if (parityMode === "multiply") return parity.statements.slice(3, 4);
    return parity.statements.slice(4);
  }, [parity.statements, parityMode]);

  useEffect(() => {
    let frame = 0;
    const storySection = storySectionRef.current;
    const storyVisuals = [...document.querySelectorAll<HTMLElement>("[data-story-visual]")];
    const atmosphereLayers = [...document.querySelectorAll<HTMLElement>("[data-story-atmosphere]")];
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    function updateProgress() {
      frame = 0;
      const experience = experienceRef.current;
      if (!experience) return;
      const rect = experience.getBoundingClientRect();
      const distance = Math.max(1, rect.height - window.innerHeight);
      setScrollProgress(Math.min(100, Math.max(0, Math.round((-rect.top / distance) * 100))));

      const readingLine = window.innerHeight * 0.32;
      const visibleSection = [...SECTION_NAV]
        .reverse()
        .find(({ id }) => {
          const section = document.getElementById(`mat01-${id}`);
          return section ? section.getBoundingClientRect().top <= readingLine : false;
      });

      const storyLine = window.innerHeight * 0.52;
      const storySteps = storySection
        ? [...storySection.querySelectorAll<HTMLElement>("[data-mat01-story-step]")]
        : [];
      const stepRects = storySteps.map((step) => step.getBoundingClientRect());
      let visibleStoryIndex = -1;
      for (let index = stepRects.length - 1; index >= 0; index -= 1) {
        if ((stepRects[index]?.top ?? Number.POSITIVE_INFINITY) <= storyLine) {
          visibleStoryIndex = index;
          break;
        }
      }
      const visibleStoryStep = storySteps[visibleStoryIndex];
      const nextStory = visibleStoryStep?.dataset.mat01StoryStep as StoryScene | undefined;
      const storySectionRect = storySection?.getBoundingClientRect();
      const storySectionBottom = storySectionRect?.bottom ?? 0;
      const storyIsVisible = Boolean(storySectionRect && storySectionRect.top < window.innerHeight && storySectionBottom > 0);

      if (storySection && storyIsVisible) {
        const discreteIndex = Math.max(0, STORY_MOTION_THEMES.findIndex((theme) => theme.scene === nextStory));
        const storyPosition = motionPreference.matches
          ? discreteIndex
          : calculateStoryPosition(stepRects.map((stepRect) => stepRect.top), storyLine);
        const theme = interpolateStoryTheme(storyPosition);
        const writeRgb = (property: string, channels: readonly number[]) => {
          storySection.style.setProperty(property, channels.join(" "));
        };

        writeRgb("--story-background-rgb", theme.background);
        writeRgb("--story-panel-rgb", theme.panel);
        writeRgb("--story-glow-rgb", theme.glow);
        writeRgb("--story-accent-rgb", theme.accent);
        experience.style.setProperty("--mat-live-accent-rgb", theme.accent.join(" "));
        storySection.style.setProperty("--story-grid-opacity", theme.gridOpacity.toFixed(3));
        storySection.style.setProperty("--story-position", storyPosition.toFixed(3));

        atmosphereLayers.forEach((layer, index) => {
          const weight = motionPreference.matches && index === discreteIndex
            ? 1
            : calculateSceneWeight(index, storyPosition);
          layer.style.setProperty("--story-layer-opacity", weight.toFixed(3));
          layer.style.setProperty("--story-layer-shift", `${((index - storyPosition) * 2.5).toFixed(2)}%`);
        });

        storyVisuals.forEach((visual, index) => {
          const weight = motionPreference.matches && index === discreteIndex
            ? 1
            : calculateSceneWeight(index, storyPosition);
          visual.style.setProperty("--story-visual-opacity", weight.toFixed(3));
          visual.style.setProperty("--story-visual-shift", `${((index - storyPosition) * 22).toFixed(2)}px`);
          visual.style.setProperty("--story-visual-scale", (0.975 + weight * 0.025).toFixed(3));
        });

        storySteps.forEach((step, index) => {
          const presence = motionPreference.matches && index === discreteIndex
            ? 1
            : Math.max(0.18, calculateSceneWeight(index, storyPosition));
          step.style.setProperty("--story-step-opacity", (0.28 + presence * 0.72).toFixed(3));
          step.style.setProperty("--story-step-shift", `${(-14 + presence * 14).toFixed(2)}px`);
        });
      } else {
        experience.style.removeProperty("--mat-live-accent-rgb");
      }

      if (nextStory && storySectionBottom > storyLine) {
        setActiveStory(nextStory);
        setActiveSection(STORY_CHAPTERS[nextStory]);
      } else if (visibleSection) {
        setActiveSection(visibleSection.id);
      }
    }
    function handleScroll() {
      if (!frame) frame = window.requestAnimationFrame(updateProgress);
    }

    updateProgress();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);
    motionPreference.addEventListener("change", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      motionPreference.removeEventListener("change", handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const experience = experienceRef.current;
    if (!experience) return;

    const revealTargets = [...experience.querySelectorAll<HTMLElement>("[data-mat01-reveal]")];
    experience.dataset.mat01RevealReady = "true";

    if (!("IntersectionObserver" in window)) {
      revealTargets.forEach((target) => { target.dataset.mat01RevealVisible = "true"; });
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target as HTMLElement;
        target.dataset.mat01RevealVisible = "true";
        observer.unobserve(target);
      });
    }, {
      rootMargin: "0px 0px -10% 0px",
      threshold: 0.08,
    });

    revealTargets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  function navigateWorkbook(direction: -1 | 1) {
    setWorkbookIndex((current) => (current + direction + content.workbook.length) % content.workbook.length);
    setIsAnswerVisible(false);
  }

  function markCurrentCardMastered() {
    setMasteredCards((current) => new Set(current).add(workbookIndex));
    if (workbookIndex < content.workbook.length - 1) {
      setWorkbookIndex((current) => current + 1);
      setIsAnswerVisible(false);
    }
  }

  function handleParityKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const current = PARITY_MODES.findIndex((mode) => mode.id === parityMode);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = (current + delta + PARITY_MODES.length) % PARITY_MODES.length;
    const nextMode = PARITY_MODES[next];
    if (!nextMode) return;
    setParityMode(nextMode.id);
    document.getElementById(`mat01-parity-tab-${nextMode.id}`)?.focus();
  }

  function goToSection(section: SectionId) {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`mat01-${section}`)?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }

  return (
    <article ref={experienceRef} className={styles.experience}>
      <a className={styles.skipLink} href="#mat01-sets">İlk konu bölümüne geç</a>

      <nav className={styles.chapterNav} aria-label="MAT-01 bölüm navigasyonu">
        <div className={styles.progressMeta}>
          <span>{content.id}</span>
          <span>{scrollProgress}%</span>
        </div>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="MAT-01 okuma ilerlemesi"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={scrollProgress}
        >
          <span style={{ width: `${scrollProgress}%` }} />
        </div>
        <label className={styles.mobileChapterSelect}>
          <span>Bölüm</span>
          <select value={activeSection} onChange={(event) => goToSection(event.target.value as SectionId)}>
            {SECTION_NAV.map((section, index) => (
              <option key={section.id} value={section.id}>
                {String(index + 1).padStart(2, "0")} · {section.label}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.chapterLinks}>
          {SECTION_NAV.map((section, index) => (
            <a
              key={section.id}
              href={`#mat01-${section.id}`}
              className={activeSection === section.id ? styles.activeChapter : undefined}
              aria-current={activeSection === section.id ? "location" : undefined}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              {section.label}
            </a>
          ))}
        </div>
      </nav>

      <section id="mat01-overview" data-mat01-section="overview" className={`${styles.learningSection} ${styles.heroSection}`}>
        <div className={styles.heroGrid} aria-hidden="true" />
        <div className={styles.heroEquationField} aria-hidden="true">
          <span>N ⊂ Z ⊂ Q ⊂ R</span>
          <span>2k</span>
          <span>2k+1</span>
          <span>n · n+1 · n+2</span>
          <span>n!</span>
        </div>
        <div className={styles.sectionInner}>
          <div className={styles.heroMeta}>
            <span>{content.id}</span>
            <span>KPSS önemi · {content.importance}</span>
          </div>
          <div className={styles.heroComposition}>
            <div className={styles.heroCopy}>
              <span className={styles.eyebrow}>Matematiğin dil katmanı</span>
              <h1>{content.mainTopic}</h1>
              <p>{content.summary[0]}</p>
              <a className={styles.startLink} href="#mat01-sets">
                Öğrenme yolunu aç <ArrowDown aria-hidden="true" />
              </a>
            </div>
            <div className={styles.heroObjectives}>
              <div className={styles.objectiveHeader}>
                <Target aria-hidden="true" />
                <span>Öğrenme hedefleri</span>
              </div>
              <ol>
                {content.objectives.map((objective, index) => (
                  <li key={objective}><span>{String(index + 1).padStart(2, "0")}</span>{objective}</li>
                ))}
              </ol>
            </div>
          </div>
          <div className={styles.heroFooter}>
            <div>
              <span>Alt konular</span>
              {content.subtopics.map((topic) => <strong key={topic}>{topic}</strong>)}
            </div>
            <div>
              <span>Ön koşul</span>
              {content.prerequisites.map((item) => <strong key={item}>{item}</strong>)}
            </div>
            <div className={styles.trendNote}>
              <span>Soru eğilimi</span>
              <strong>{content.trend}</strong>
              <small>{content.trendNote}</small>
            </div>
          </div>
        </div>
      </section>

      <section ref={storySectionRef} className={`${styles.learningSection} ${styles.storySection}`}>
        <div className={styles.storyAtmosphere} aria-hidden="true">
          <div className={styles.storyAtmosphereViewport}>
            {STORY_MOTION_THEMES.map((theme, index) => (
              <span
                key={theme.scene}
                data-story-atmosphere={theme.scene}
                style={{
                  "--story-layer-opacity": index === 0 ? 1 : 0,
                  "--story-layer-background-rgb": theme.background.join(" "),
                  "--story-layer-glow-rgb": theme.glow.join(" "),
                  "--story-layer-accent-rgb": theme.accent.join(" "),
                  "--story-layer-grid-opacity": theme.gridOpacity,
                } as CSSProperties}
              />
            ))}
          </div>
        </div>
        <div className={styles.sectionInner}>
          <SectionHeader index="01–05" eyebrow="Kavram laboratuvarı" title="Temel kavramları bir çalışma hattında izle." intro={content.objectives.join(" · ")} />
          <div className={styles.storyShell}>
            <div className={styles.storySteps}>
              <StoryStep id="mat01-sets" scene="sets" index={1} eyebrow="MAT-01.1" title="Sayı kümeleri" intro={getStudySection(content, 0).bullets[0]} active={activeStory === "sets"}>
                <dl className={styles.storyDefinitionList}>
                  {sets.statements.map((statement) => {
                    const { term, definition } = splitDefinition(statement);
                    return <div key={statement}><dt>{term}</dt><dd>{definition}</dd></div>;
                  })}
                </dl>
                <StudyMargin section={getStudySection(content, 0)} />
              </StoryStep>

              <StoryStep id="mat01-parity" scene="parity" index={2} eyebrow="İşlem davranışları" title="Teklik ve çiftlik" intro={getStudySection(content, 1).bullets[0]} active={activeStory === "parity"}>
                <div className={styles.segmentedControl} role="tablist" aria-label="Teklik çiftlik işlem türü" onKeyDown={handleParityKeyDown}>
                  {PARITY_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      id={`mat01-parity-tab-${mode.id}`}
                      type="button"
                      role="tab"
                      aria-selected={parityMode === mode.id}
                      aria-controls="mat01-parity-panel"
                      tabIndex={parityMode === mode.id ? 0 : -1}
                      onClick={() => setParityMode(mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <div id="mat01-parity-panel" role="tabpanel" className={styles.parityPanel}>
                  <span>Aktif kural alanı</span>
                  {parityStatements.map((statement) => {
                    const { term, definition } = splitDefinition(statement);
                    return <div key={statement}><strong>{term}</strong><p>{definition}</p></div>;
                  })}
                </div>
                <StudyMargin section={getStudySection(content, 1)} />
              </StoryStep>

              <StoryStep id="mat01-primes" scene="prime" index={3} eyebrow="Tanım" title="Asallık" intro={getStudySection(content, 2).bullets[0]} active={activeStory === "prime"}>
                <div className={styles.storyStatementList}>
                  {primes.statements.slice(0, 3).map((statement) => <p key={statement}>{statement}</p>)}
                </div>
              </StoryStep>

              <StoryStep id="mat01-coprime" scene="coprime" index={4} eyebrow="İki sayı arasındaki ilişki" title="Aralarında asal" intro={getStudySection(content, 2).bullets[2]} active={activeStory === "coprime"}>
                <div className={styles.storyStatementList}><p>{primes.statements[3]}</p></div>
                <StudyMargin section={getStudySection(content, 2)} />
              </StoryStep>

              <StoryStep id="mat01-sequences" scene="sequences" index={5} eyebrow="MAT-01.2" title="Ardışık sayılar" intro={getStudySection(content, 3).bullets[0]} active={activeStory === "sequences"}>
                <dl className={styles.storyDefinitionList}>
                  {sequences.statements.map((statement) => {
                    const { term, definition } = splitDefinition(statement);
                    return <div key={statement}><dt>{term}</dt><dd>{definition}</dd></div>;
                  })}
                </dl>
                <StudyMargin section={getStudySection(content, 3)} />
              </StoryStep>

              <StoryStep id="mat01-factorial" scene="factorial" index={6} eyebrow="MAT-01.3" title="Faktöriyel" intro={getStudySection(content, 4).bullets[1]} active={activeStory === "factorial"}>
                <div className={styles.storyStatementList}>
                  {factorial.statements.map((statement) => <p key={statement}>{statement}</p>)}
                </div>
                <StudyMargin section={getStudySection(content, 4)} />
              </StoryStep>
            </div>
            <StoryStage activeScene={activeStory} parityMode={parityMode} primeNumbers={primeNumbers} />
          </div>
        </div>
      </section>

      <section id="mat01-traps" data-mat01-section="traps" className={`${styles.learningSection} ${styles.trapsSection}`}>
        <div className={styles.sectionInner}>
          <SectionHeader index="06" eyebrow="Hata önleme" title="Birbirine benzeyenleri ayır." intro={content.confusions[0].detail} revealOrder={0} />
          <div className={styles.trapComposition}>
            <div className={styles.confusionList}>
              <div className={styles.trapLabel} data-mat01-reveal style={getRevealStyle(1)}><CircleHelp aria-hidden="true" /><span>Karıştırılan bilgiler</span></div>
              {content.confusions.map((item, index) => (
                <details key={item.title}>
                  <summary data-mat01-reveal style={getRevealStyle(index + 2)}><span>{String(index + 1).padStart(2, "0")}</span>{item.title}</summary>
                  <p>{item.detail}</p>
                </details>
              ))}
            </div>
            <div className={styles.cautionList}>
              <div className={styles.trapLabel} data-mat01-reveal style={getRevealStyle(1)}><TriangleAlert aria-hidden="true" /><span>Dikkat edilecek noktalar</span></div>
              <ol>
                {content.cautions.map((caution, index) => <li key={caution}><span data-mat01-reveal style={getRevealStyle(index + 2)}>{String(index + 1).padStart(2, "0")}</span><p data-mat01-reveal style={getRevealStyle(index + 2)}>{caution}</p></li>)}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section id="mat01-workbook" data-mat01-section="workbook" className={`${styles.learningSection} ${styles.workbookSection}`}>
        <div className={styles.sectionInner}>
          <SectionHeader index="07" eyebrow="Active recall · 14 kart" title="Cevabı görmeden önce geri çağır." intro="" revealOrder={0} />
          <div className={styles.workbookProgress} aria-label={`${content.workbook.length} workbook kartında ilerleme`}>
            {content.workbook.map((card, index) => (
              <button
                key={card.question}
                type="button"
                aria-label={`${index + 1}. workbook kartına git`}
                aria-current={workbookIndex === index ? "step" : undefined}
                className={`${workbookIndex === index ? styles.currentWorkbookTick : ""} ${masteredCards.has(index) ? styles.masteredWorkbookTick : ""}`}
                onClick={() => { setWorkbookIndex(index); setIsAnswerVisible(false); }}
              >
                <span>{masteredCards.has(index) ? <Check aria-hidden="true" /> : index + 1}</span>
              </button>
            ))}
          </div>
          <div className={styles.workbookStage}>
            <div className={styles.workbookQuestion}>
              <span data-mat01-reveal style={getRevealStyle(1)}>SORU {String(workbookIndex + 1).padStart(2, "0")} / {content.workbook.length}</span>
              <h3 data-mat01-reveal style={getRevealStyle(2)}>{currentWorkbook.question}</h3>
              <button type="button" onClick={() => setIsAnswerVisible((visible) => !visible)} aria-expanded={isAnswerVisible}>
                {isAnswerVisible ? <RotateCcw aria-hidden="true" /> : <BookOpenCheck aria-hidden="true" />}
                {isAnswerVisible ? "Cevabı kapat" : "Cevabı göster"}
              </button>
            </div>
            <div className={`${styles.workbookAnswer} ${isAnswerVisible ? styles.visibleWorkbookAnswer : ""}`} aria-live="polite">
              <span data-mat01-reveal style={getRevealStyle(2)}>CEVAP</span>
              <p data-mat01-reveal style={getRevealStyle(3)}>{isAnswerVisible ? currentWorkbook.answer : "?"}</p>
              {isAnswerVisible && (
                <button type="button" onClick={markCurrentCardMastered}>
                  <Check aria-hidden="true" /> Bunu biliyorum
                </button>
              )}
            </div>
          </div>
          <div className={styles.workbookNavigation}>
            <button type="button" onClick={() => navigateWorkbook(-1)} aria-label="Önceki workbook kartı"><ArrowLeft aria-hidden="true" /></button>
            <span data-mat01-reveal style={getRevealStyle(4)}>{masteredCards.size} / {content.workbook.length} geri çağrıldı</span>
            <button type="button" onClick={() => navigateWorkbook(1)} aria-label="Sonraki workbook kartı"><ArrowRight aria-hidden="true" /></button>
          </div>
        </div>
      </section>

      <section id="mat01-summary" data-mat01-section="summary" className={`${styles.learningSection} ${styles.summarySection}`}>
        <div className={styles.sectionInner}>
          <SectionHeader index="08" eyebrow="Konu özeti" title="Bir dakikada bütün yapı." intro={content.summary[0]} revealOrder={0} />
          <div className={styles.summaryFlow}>
            {content.summary.slice(1).map((paragraph, index) => (
              <article key={paragraph}>
                <span data-mat01-reveal style={getRevealStyle(index + 1)}>{String(index + 1).padStart(2, "0")}</span>
                <p data-mat01-reveal style={getRevealStyle(index + 1)}>{paragraph}</p>
              </article>
            ))}
          </div>
          <div className={styles.nextTopic}>
            <Sigma aria-hidden="true" />
            <div data-mat01-reveal style={getRevealStyle(6)}><span>Sonraki konu</span>{content.nextTopics.map((topic) => <strong key={topic}>{topic}</strong>)}</div>
            <ArrowRight aria-hidden="true" />
          </div>
        </div>
      </section>
    </article>
  );
}
