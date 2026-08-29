"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import styles from "../cog01.module.css";
import { dmMono, dmSans, playfairDisplay } from "../_lib/fonts";
import { MotionPreferenceProvider, useMotionPreference } from "../_lib/motion-preference";
import type { LessonContent, LessonSection } from "../_lib/types";
import { CompareSection } from "./compare-section";
import { HeroSection } from "./hero-section";
import { IntroSection } from "./intro-section";
import { MotionToggle } from "./motion-toggle";
import { PracticeSection } from "./practice-section";
import { SplitSection } from "./split-section";
import { WideSection } from "./wide-section";

function renderSection(section: LessonSection) {
  switch (section.kind) {
    case "hero":
      return <HeroSection key={section.id} section={section} />;
    case "intro":
      return <IntroSection key={section.id} section={section} />;
    case "split":
      return <SplitSection key={section.id} section={section} />;
    case "wide":
      return <WideSection key={section.id} section={section} />;
    case "compare":
      return <CompareSection key={section.id} section={section} />;
    case "practice":
      return <PracticeSection key={section.id} section={section} />;
    default:
      return null;
  }
}

/**
 * design-lab referansındaki `.top` ilerleme çubuğu — sahne (hero hariç)
 * sayısına göre %.
 *
 * PERFORMANS: eskiden `useState` tutuyordu ve bu state SAYFANIN KÖKÜNDE
 * duruyordu. Her bölüm geçişinde kök bileşen yeniden render oluyor, bu da 11
 * bölümü + 9 `LessonMap`i + 9 `MapTeachingOverlay`i yeniden mutabakata
 * sokuyordu; overlay'ler de her mutabakatta tüm işaretlerini `map.project()`
 * ile yeniden projeliyordu. Scroll sırasında yapılabilecek en pahalı iş.
 *
 * Artık React ağacına hiç dokunulmuyor: değer rAF ile birleştirilip doğrudan
 * DOM'a yazılıyor. Görsel sonuç aynı, render sayısı sıfır.
 */
function useProgressBar(content: LessonContent) {
  const fillRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const trackedIds = content.sections.filter((section) => section.kind !== "hero").map((section) => section.id);
    const elements = trackedIds.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    let painted = -1;
    let pending = -1;
    let frame = 0;

    const flush = () => {
      frame = 0;
      if (pending === painted) return;
      painted = pending;
      if (fillRef.current) fillRef.current.style.width = `${painted}%`;
      if (labelRef.current) labelRef.current.textContent = `%${painted} tamamlandı`;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = elements.indexOf(entry.target as HTMLElement);
          if (index === -1) continue;
          pending = Math.round(((index + 1) / elements.length) * 100);
        }
        if (pending !== painted && !frame) frame = requestAnimationFrame(flush);
      },
      { threshold: 0.55 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [content.sections]);

  return { fillRef, labelRef };
}

export function GeographyLessonPage({ content }: { content: LessonContent }) {
  return (
    <MotionPreferenceProvider>
      <LessonShell content={content} />
    </MotionPreferenceProvider>
  );
}

function LessonShell({ content }: { content: LessonContent }) {
  const { fillRef, labelRef } = useProgressBar(content);
  const { attribute } = useMotionPreference();

  return (
    <div
      className={`${styles.page} ${dmSans.variable} ${dmMono.variable} ${playfairDisplay.variable}`}
      /* Yalnızca kullanıcının açık seçiminde basılır; "Sistem"de yoktur. */
      data-motion={attribute}
    >
      <header className={styles.topbar}>
        <div className={styles.topbarMark}>
          {content.meta.code}
          <span>{content.meta.title}</span>
        </div>
        <div className={styles.topbarRight}>
          <MotionToggle />
          <div className={styles.progress}>
            <div className={styles.progressTrack}>
              <div ref={fillRef} className={styles.progressFill} style={{ width: "0%" }} />
            </div>
            <span ref={labelRef}>%0 tamamlandı</span>
          </div>
        </div>
      </header>
      <main className={styles.main}>{content.sections.map(renderSection)}</main>
      <footer className={styles.footer}>
        <b>{content.meta.code} tamamlandı</b>
        <span>{content.meta.footerNote}</span>
      </footer>
      <details className={styles.sourceNote}>
        <summary>Kaynak notu</summary>
        <p>{content.meta.sourceNote}</p>
      </details>
    </div>
  );
}
