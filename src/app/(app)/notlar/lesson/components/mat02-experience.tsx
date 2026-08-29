"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  Eye,
  Layers3,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Mat02Content } from "../mat02-data";
import { calculateMat02ChapterPosition, interpolateMat02Theme } from "../mat02-motion";
import styles from "./mat02-experience.module.css";

type Mat02ExperienceProps = {
  content: Mat02Content;
};

type ChapterId = "definitions" | "decomposition" | "swap" | "limits" | "traps" | "workbook" | "summary";
type DefinitionMode = "digit" | "place";
type SwapMode = "sum" | "difference" | "reverse";

const CHAPTERS: readonly { id: ChapterId; short: string; title: string }[] = [
  { id: "definitions", short: "01", title: "Temel tanımlar" },
  { id: "decomposition", short: "02", title: "Çözümleme" },
  { id: "swap", short: "03", title: "Ezber üçlüsü" },
  { id: "limits", short: "04", title: "Adetler ve uçlar" },
  { id: "traps", short: "05", title: "Hata önleme" },
  { id: "workbook", short: "06", title: "Aktif recall" },
  { id: "summary", short: "07", title: "Konu özeti" },
] as const;

const CORE_CHAPTER_IDS = new Set<ChapterId>(["definitions", "decomposition", "swap", "limits"]);

function toRgb(value: readonly number[]) {
  return value.join(" ");
}

function SectionHeading({
  number,
  label,
  title,
  description,
}: {
  number: string;
  label: string;
  title: string;
  description?: string;
}) {
  return (
    <header className={styles.sectionHeading} data-mat02-reveal>
      <span className={styles.sectionNumber}>{number}</span>
      <div>
        <p>{label}</p>
        <h2>{title}</h2>
        {description ? <span>{description}</span> : null}
      </div>
    </header>
  );
}

function SourceLines({ lines }: { lines: string[] }) {
  return (
    <ul className={styles.sourceLines}>
      {lines.map((line, index) => (
        <li key={line} data-mat02-reveal style={{ "--reveal-order": index } as CSSProperties}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          <p>{line}</p>
        </li>
      ))}
    </ul>
  );
}

function PlaceValueBoard({ mode }: { mode: DefinitionMode }) {
  const values = mode === "digit" ? ["4", "7", "3"] : ["400", "70", "3"];

  return (
    <div className={styles.placeBoard} aria-label="473 sayısının yüzler, onlar ve birler basamakları">
      <div className={styles.placeLabels} aria-hidden="true">
        <span>Yüzler</span>
        <span>Onlar</span>
        <span>Birler</span>
      </div>
      <div className={styles.placeDigits} data-mode={mode}>
        {values.map((value, index) => (
          <span key={`${mode}-${value}-${index}`} className={index === 1 ? styles.focusDigit : undefined}>
            {value}
          </span>
        ))}
      </div>
      <div className={styles.placeEquation} aria-live="polite">
        <span>473&apos;te 7</span>
        <strong>{mode === "digit" ? "7" : "70"}</strong>
        <span>{mode === "digit" ? "sayı değeri" : "basamak değeri"}</span>
      </div>
    </div>
  );
}

function DecompositionStage({ phase }: { phase: number }) {
  return (
    <div className={styles.decompositionStage} data-phase={phase} aria-label="473 sayısının basamaklarına çözümlenmesi">
      <div className={styles.decompositionLabels} aria-hidden="true">
        <span>Yüzler</span>
        <span>Onlar</span>
        <span>Birler</span>
      </div>
      <div className={styles.decompositionDigits}>
        <span>4</span>
        <span>7</span>
        <span>3</span>
      </div>
      <div className={styles.decompositionMultipliers} aria-hidden="true">
        <span>4 × 100</span>
        <span>7 × 10</span>
        <span>3 × 1</span>
      </div>
      <div className={styles.decompositionResult}>
        <strong>400</strong><i>+</i><strong>70</strong><i>+</i><strong>3</strong>
      </div>
      <p>473 = 400 + 70 + 3</p>
    </div>
  );
}

function SwapStage({ mode }: { mode: SwapMode }) {
  const isReverse = mode === "reverse";
  const formula = mode === "sum"
    ? "ab + ba = 11(a+b)"
    : mode === "difference"
      ? "ab − ba = 9(a−b)"
      : "abc − cba = 99(a−c)";
  const code = mode === "sum" ? "11" : mode === "difference" ? "9" : "99";

  return (
    <div className={styles.swapStage} key={mode} aria-live="polite">
      <div className={styles.swapHeader}>
        <span>{isReverse ? "üç basamak" : "iki basamak"}</span>
        <strong>{mode === "sum" ? "toplam" : "fark"}</strong>
      </div>
      <div className={styles.swapRows} data-length={isReverse ? "three" : "two"}>
        <div className={styles.swapRow}>
          <span>a</span>{isReverse ? <span>b</span> : null}<span>{isReverse ? "c" : "b"}</span>
        </div>
        <div className={styles.swapArrows} aria-hidden="true">
          <ArrowDown /><RotateCcw /><ArrowDown />
        </div>
        <div className={styles.swapRow}>
          <span>{isReverse ? "c" : "b"}</span>{isReverse ? <span>b</span> : null}<span>a</span>
        </div>
      </div>
      <div className={styles.swapFormula}>
        <span>{formula}</span>
        <strong>{code}</strong>
      </div>
    </div>
  );
}

export function Mat02Experience({ content }: Mat02ExperienceProps) {
  const experienceRef = useRef<HTMLElement>(null);
  const decompositionRef = useRef<HTMLElement>(null);
  const [activeChapter, setActiveChapter] = useState<ChapterId>("definitions");
  const [scrollProgress, setScrollProgress] = useState(0);
  const [decompositionPhase, setDecompositionPhase] = useState(0);
  const [definitionMode, setDefinitionMode] = useState<DefinitionMode>("digit");
  const [swapMode, setSwapMode] = useState<SwapMode>("sum");
  const [workbookIndex, setWorkbookIndex] = useState(0);
  const [isAnswerVisible, setIsAnswerVisible] = useState(false);
  const [masteredCards, setMasteredCards] = useState<ReadonlySet<number>>(() => new Set());

  const currentWorkbook = content.workbook[workbookIndex];
  if (!currentWorkbook) throw new Error(`MAT-02 workbook kartı bulunamadı: ${workbookIndex + 1}`);

  const activeChapterMeta = useMemo(
    () => CHAPTERS.find((chapter) => chapter.id === activeChapter) ?? CHAPTERS[0],
    [activeChapter],
  );

  useEffect(() => {
    let frame = 0;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    function updateScrollState() {
      frame = 0;
      const experience = experienceRef.current;
      if (!experience) return;

      const experienceRect = experience.getBoundingClientRect();
      const scrollDistance = Math.max(1, experienceRect.height - window.innerHeight);
      setScrollProgress(Math.round(Math.min(1, Math.max(0, -experienceRect.top / scrollDistance)) * 100));

      const readingLine = window.innerHeight * 0.42;
      const chapterElements = CHAPTERS.map(({ id }) => document.getElementById(`mat02-${id}`)).filter(
        (element): element is HTMLElement => Boolean(element),
      );
      const chapterTops = chapterElements.map((element) => element.getBoundingClientRect().top);
      const visibleIndex = [...chapterTops].reverse().findIndex((top) => top <= readingLine);
      const chapterIndex = visibleIndex === -1 ? 0 : chapterTops.length - 1 - visibleIndex;
      const visibleChapter = CHAPTERS[chapterIndex];
      if (visibleChapter) setActiveChapter(visibleChapter.id);

      const coreElements = CHAPTERS.filter(({ id }) => CORE_CHAPTER_IDS.has(id))
        .map(({ id }) => document.getElementById(`mat02-${id}`))
        .filter((element): element is HTMLElement => Boolean(element));
      const coreTops = coreElements.map((element) => element.getBoundingClientRect().top);
      const rawPosition = calculateMat02ChapterPosition(coreTops, readingLine);
      const theme = interpolateMat02Theme(motionPreference.matches ? Math.round(rawPosition) : rawPosition);
      experience.style.setProperty("--mat02-bg", toRgb(theme.background));
      experience.style.setProperty("--mat02-surface", toRgb(theme.surface));
      experience.style.setProperty("--mat02-accent", toRgb(theme.accent));
      experience.style.setProperty("--mat02-glow", toRgb(theme.glow));
      experience.style.setProperty("--mat02-grid-opacity", String(theme.gridOpacity));

      const decomposition = decompositionRef.current;
      if (decomposition) {
        const rect = decomposition.getBoundingClientRect();
        const localDistance = Math.max(1, rect.height - window.innerHeight * 0.7);
        const localProgress = Math.min(1, Math.max(0, (window.innerHeight * 0.46 - rect.top) / localDistance));
        setDecompositionPhase(localProgress < 0.34 ? 0 : localProgress < 0.68 ? 1 : 2);
      }
    }

    function handleScroll() {
      if (!frame) frame = window.requestAnimationFrame(updateScrollState);
    }

    updateScrollState();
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
    const targets = [...experience.querySelectorAll<HTMLElement>("[data-mat02-reveal]")];
    experience.dataset.mat02RevealReady = "true";

    if (!("IntersectionObserver" in window)) {
      targets.forEach((target) => { target.dataset.mat02RevealVisible = "true"; });
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target as HTMLElement;
        target.dataset.mat02RevealVisible = "true";
        observer.unobserve(target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  function goToChapter(chapter: ChapterId) {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`mat02-${chapter}`)?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  }

  function changeWorkbook(direction: -1 | 1) {
    setWorkbookIndex((current) => (current + direction + content.workbook.length) % content.workbook.length);
    setIsAnswerVisible(false);
  }

  function handleWorkbookKeyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    changeWorkbook(event.key === "ArrowRight" ? 1 : -1);
  }

  function toggleMastered() {
    setMasteredCards((current) => {
      const next = new Set(current);
      if (next.has(workbookIndex)) next.delete(workbookIndex);
      else next.add(workbookIndex);
      return next;
    });
  }

  return (
    <article ref={experienceRef} className={styles.experience}>
      <a className={styles.skipLink} href="#mat02-definitions">İlk öğrenme bölümüne geç</a>

      <div className={styles.mobileProgress} aria-hidden="true">
        <span>{activeChapterMeta.short} · {activeChapterMeta.title}</span>
        <i><b style={{ width: `${scrollProgress}%` }} /></i>
      </div>

      <nav className={styles.chapterRail} aria-label="MAT-02 bölüm navigasyonu">
        <div className={styles.railProgress}>
          <span>{content.id}</span>
          <strong>{scrollProgress}%</strong>
          <i><b style={{ height: `${scrollProgress}%` }} /></i>
        </div>
        {CHAPTERS.map((chapter) => (
          <button
            key={chapter.id}
            type="button"
            className={activeChapter === chapter.id ? styles.activeRailItem : undefined}
            aria-current={activeChapter === chapter.id ? "step" : undefined}
            onClick={() => goToChapter(chapter.id)}
          >
            <span>{chapter.short}</span>
            <strong>{chapter.title}</strong>
          </button>
        ))}
      </nav>

      <section id="mat02-overview" className={styles.hero}>
        <div className={styles.heroPositionGrid} aria-label="473 sayısının basamak yerleşimi">
          <div className={styles.heroPlaceLabels}><span>Yüzler</span><span>Onlar</span><span>Birler</span></div>
          <div className={styles.heroDigits}><span>4</span><span>7</span><span>3</span></div>
          <div className={styles.heroValues}><span>400</span><span>70</span><span>3</span></div>
          <strong>473</strong>
        </div>

        <div className={styles.heroCopy}>
          <div className={styles.heroIdentity}><span>{content.id}</span><span>KPSS önemi · {content.importance}</span></div>
          <h1>{content.mainTopic}</h1>
          <p>Bir sayının anlamı, rakamın bulunduğu konumla kurulur.</p>
          <button type="button" onClick={() => goToChapter("definitions")}>
            Konumu okumaya başla <ArrowDown aria-hidden="true" />
          </button>
        </div>

        <div className={styles.heroObjectives}>
          <span>Öğrenme hedefleri</span>
          <ol>
            {content.objectives.map((objective, index) => (
              <li key={objective}><b>{String(index + 1).padStart(2, "0")}</b>{objective}</li>
            ))}
          </ol>
        </div>

        <footer className={styles.heroFooter}>
          <div><span>Ön koşul</span>{content.prerequisites.map((item) => <strong key={item}>{item}</strong>)}</div>
          <div><span>Alt konu</span>{content.subtopics.map((item) => <strong key={item}>{item}</strong>)}</div>
          <div><span>Soru eğilimi</span><strong>{content.trend}</strong><small>{content.trendNote}</small></div>
        </footer>
      </section>

      <main className={styles.learningTrack}>
        <div className={styles.atmosphere} aria-hidden="true"><span /><span /></div>

        <section id="mat02-definitions" data-mat02-chapter className={styles.chapterSection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="01" label="Temel tanımlar" title="Rakam aynı, değer konumla değişir." />
            <div className={styles.definitionLayout}>
              <div className={styles.definitionCopy}>
                <div className={styles.segmentedControl} role="group" aria-label="473 sayısındaki 7'nin değer türü">
                  <button type="button" aria-pressed={definitionMode === "digit"} onClick={() => setDefinitionMode("digit")}>Sayı değeri</button>
                  <button type="button" aria-pressed={definitionMode === "place"} onClick={() => setDefinitionMode("place")}>Basamak değeri</button>
                </div>
                <h3>{definitionMode === "digit" ? "Rakamın kendisi" : "Rakam × konum değeri"}</h3>
                <p>{content.studySections[0]?.bullets[definitionMode === "digit" ? 0 : 1]}</p>
                <SourceLines lines={content.rawNotes.slice(0, 2)} />
              </div>
              <PlaceValueBoard mode={definitionMode} />
            </div>
          </div>
        </section>

        <section ref={decompositionRef} id="mat02-decomposition" data-mat02-chapter className={styles.decompositionSection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="02" label="Çözümleme" title="Sayıyı, taşıdığı değerlere ayır." description={content.studySections[1]?.title} />
            <div className={styles.decompositionLayout}>
              <div className={styles.decompositionNarrative}>
                <article data-active={decompositionPhase === 0} data-mat02-reveal>
                  <span>Konumu gör</span><h3>4 | 7 | 3</h3><p>{content.studySections[0]?.bullets[0]}</p>
                </article>
                <article data-active={decompositionPhase === 1} data-mat02-reveal>
                  <span>Değere çevir</span><h3>400 + 70 + 3</h3><p>{content.rawNotes[7]}</p>
                </article>
                <article data-active={decompositionPhase === 2} data-mat02-reveal>
                  <span>Genelle</span><h3>ab · abc</h3><p>{content.studySections[1]?.bullets[0]}</p>
                </article>
              </div>
              <div className={styles.decompositionSticky}>
                <DecompositionStage phase={decompositionPhase} />
                <div className={styles.generalFormulas}>
                  <p><span>İki basamak</span><strong>ab = 10a + b</strong></p>
                  <p><span>Üç basamak</span><strong>abc = 100a + 10b + c</strong></p>
                </div>
              </div>
            </div>
            <SourceLines lines={[content.rawNotes[2], content.rawNotes[9], content.studySections[1]?.bullets[1]].filter((line): line is string => Boolean(line))} />
          </div>
        </section>

        <section id="mat02-swap" data-mat02-chapter className={styles.chapterSection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="03" label="Ezber üçlüsü" title="Yer değiştir; sonucu tek bakışta kodla." />
            <div className={styles.swapLayout}>
              <div className={styles.swapControl}>
                <div className={styles.segmentedControl} role="group" aria-label="Rakam değiştirme kuralı">
                  <button type="button" aria-pressed={swapMode === "sum"} onClick={() => setSwapMode("sum")}>Toplam → 11</button>
                  <button type="button" aria-pressed={swapMode === "difference"} onClick={() => setSwapMode("difference")}>Fark → 9</button>
                  <button type="button" aria-pressed={swapMode === "reverse"} onClick={() => setSwapMode("reverse")}>Üç basamak → 99</button>
                </div>
                <SwapStage mode={swapMode} />
              </div>
              <div className={styles.memoryRules}>
                {content.studySections[2]?.bullets.map((rule, index) => (
                  <button key={rule} type="button" onClick={() => setSwapMode((["sum", "difference", "reverse"] as const)[index] ?? "sum")}>
                    <span>{String(index + 1).padStart(2, "0")}</span><strong>{rule}</strong>
                  </button>
                ))}
              </div>
            </div>
            <SourceLines lines={[content.rawNotes[3], content.rawNotes[4], content.rawNotes[11]]} />
          </div>
        </section>

        <section id="mat02-limits" data-mat02-chapter className={styles.limitsSection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="04" label="Sayı adetleri ve uç değerler" title="Önce slotu, sonra koşulu oku." />
            <div className={styles.limitsLayout}>
              <div className={styles.countFormula} data-mat02-reveal>
                <span>n basamaklı sayı adedi</span>
                <strong>9×10<sup>(n−1)</sup></strong>
                <p>{content.studySections[3]?.bullets[0]}</p>
                <div><span>10</span><i>→</i><span>99</span><b>90 sayı</b></div>
              </div>
              <div className={styles.extremeWorkbench} data-mat02-reveal>
                <div className={styles.slotHeader}><LockKeyhole aria-hidden="true" /><span>En soldaki basamak 0 olamaz</span></div>
                <div className={styles.extremeRows}>
                  <div><span>En büyük</span><strong><i>9</i><i>8</i><i>7</i></strong></div>
                  <div><span>En küçük</span><strong><i>1</i><i>0</i><i>2</i></strong></div>
                  <div className={styles.rejectedValue}><span>Koşulu kaçırır</span><strong><i>1</i><i>0</i><i>0</i></strong><b>Rakamlar farklı değil</b></div>
                </div>
                <p>{content.studySections[3]?.bullets[1]}</p>
              </div>
            </div>
            <SourceLines lines={[content.rawNotes[5], content.rawNotes[6], content.rawNotes[8], content.rawNotes[10]]} />
          </div>
        </section>

        <section id="mat02-traps" data-mat02-chapter className={styles.trapSection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="05" label="Hata önleme" title="Benzer görünen soruları ayır." />
            <div className={styles.comparisonTable}>
              <div className={styles.comparisonHeader}><span>Karışan</span><span>Doğru ayrım</span></div>
              {content.confusions.map((confusion, index) => (
                <article key={confusion.title} data-mat02-reveal style={{ "--reveal-order": index } as CSSProperties}>
                  <div><span>{String(index + 1).padStart(2, "0")}</span><h3>{confusion.title}</h3></div>
                  <p>{confusion.detail}</p>
                </article>
              ))}
            </div>
            <div className={styles.cautionRail}>
              <header><CircleAlert aria-hidden="true" /><span>Dikkat edilecek noktalar</span></header>
              <ol>
                {content.cautions.map((caution, index) => (
                  <li key={caution} data-mat02-reveal><span>{String(index + 1).padStart(2, "0")}</span><p>{caution}</p></li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="mat02-workbook" data-mat02-chapter className={styles.workbookSection} onKeyDown={handleWorkbookKeyboard}>
          <div className={styles.sectionInner}>
            <SectionHeading number="06" label={`Active recall · ${content.workbook.length} kart`} title="Cevabı açmadan önce konumu zihninde kur." />
            <div className={styles.workbookProgress} role="progressbar" aria-label="Workbook ilerlemesi" aria-valuemin={1} aria-valuemax={content.workbook.length} aria-valuenow={workbookIndex + 1}>
              {content.workbook.map((card, index) => (
                <button key={card.question} type="button" aria-label={`${index + 1}. workbook kartına git`} aria-current={index === workbookIndex ? "step" : undefined} onClick={() => { setWorkbookIndex(index); setIsAnswerVisible(false); }}>
                  <span>{index + 1}</span>
                </button>
              ))}
            </div>
            <div className={styles.workbookFrame} data-mat02-reveal>
              <div className={styles.workbookQuestion}>
                <span>Soru {String(workbookIndex + 1).padStart(2, "0")} / {content.workbook.length}</span>
                <h3>{currentWorkbook.question}</h3>
                <button type="button" aria-expanded={isAnswerVisible} onClick={() => setIsAnswerVisible((current) => !current)}>
                  <Eye aria-hidden="true" /> {isAnswerVisible ? "Cevabı kapat" : "Cevabı göster"}
                </button>
              </div>
              <div className={styles.workbookAnswer} data-visible={isAnswerVisible} aria-live="polite">
                <span>Cevap</span>
                <p>{isAnswerVisible ? currentWorkbook.answer : "Önce kendi cevabını kur."}</p>
              </div>
            </div>
            <div className={styles.workbookControls}>
              <button type="button" aria-label="Önceki workbook kartı" onClick={() => changeWorkbook(-1)}><ArrowLeft aria-hidden="true" /></button>
              <button type="button" className={masteredCards.has(workbookIndex) ? styles.masteredButton : undefined} aria-pressed={masteredCards.has(workbookIndex)} onClick={toggleMastered}>
                <Check aria-hidden="true" /> {masteredCards.has(workbookIndex) ? "Hatırlandı" : "Hatırladım"}
              </button>
              <span>{masteredCards.size} / {content.workbook.length} geri çağrıldı</span>
              <button type="button" aria-label="Sonraki workbook kartı" onClick={() => changeWorkbook(1)}><ArrowRight aria-hidden="true" /></button>
            </div>
          </div>
        </section>

        <section id="mat02-summary" data-mat02-chapter className={styles.summarySection}>
          <div className={styles.sectionInner}>
            <SectionHeading number="07" label="Konu özeti" title="Konumdan değere, tek bir sistem." />
            <div className={styles.summaryFlow}>
              {content.summary.map((paragraph, index) => (
                <article key={paragraph} data-mat02-reveal><span>{String(index + 1).padStart(2, "0")}</span><p>{paragraph}</p></article>
              ))}
            </div>
            <details className={styles.sourceDisclosure}>
              <summary><Layers3 aria-hidden="true" /> Kaynak durumu</summary>
              <div>
                <section><h3>Ham not kaynağı</h3><p>{content.rawNoteIntro}</p></section>
                {content.resources.map((resource) => (
                  <section key={resource.title}><h3>{resource.title}</h3>{resource.items.map((item) => <p key={item}>{item}</p>)}</section>
                ))}
                <section><h3>Editör kontrol listesi</h3>{content.editorChecklist.map((item) => <p key={item}>[ ] {item}</p>)}</section>
              </div>
            </details>
            <div className={styles.nextTopic} data-mat02-reveal>
              <span>Sonraki konu</span>{content.nextTopics.map((topic) => <strong key={topic}>{topic}</strong>)}
            </div>
          </div>
        </section>
      </main>
    </article>
  );
}
