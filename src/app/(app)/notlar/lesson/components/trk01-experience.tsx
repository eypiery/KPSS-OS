"use client";

import { useState, useEffect } from "react";
import type { Trk01Content } from "../trk01-data";
import { Trk01Nav } from "@/features/trk01/components/trk01-nav";
import { Scene01Hero } from "@/features/trk01/components/scene-01-hero";
import { Scene02GozShift } from "@/features/trk01/components/scene-02-göz-shift";
import { Scene03MeaningTypes } from "@/features/trk01/components/scene-03-meaning-types";
import { Scene04BondTest } from "@/features/trk01/components/scene-04-bond-test";
import { Scene05Relations } from "@/features/trk01/components/scene-05-relations";
import { Scene06IdiomProverb } from "@/features/trk01/components/scene-06-idiom-proverb";
import { Scene07WordGroups } from "@/features/trk01/components/scene-07-word-groups";
import { Scene08ExamTraps } from "@/features/trk01/components/scene-08-exam-traps";
import { Scene09Recall } from "@/features/trk01/components/scene-09-recall";

import "@/features/trk01/trk01.css";

export interface Trk01ExperienceProps {
  content: Trk01Content;
  subjectHref: string;
  subjectLabel: string;
  next: { href: string; title: string } | null;
}

const SCENE_IDS = [
  "scene-01",
  "scene-02",
  "scene-03",
  "scene-04",
  "scene-05",
  "scene-06",
  "scene-07",
  "scene-08",
  "scene-09",
];

export function Trk01Experience({
  content,
  subjectHref,
  subjectLabel,
  next,
}: Trk01ExperienceProps) {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSceneNumber, setActiveSceneNumber] = useState(1);

  // Scroll Progress & Active Scene Observer
  useEffect(() => {
    let frame = 0;

    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
        const currentScroll = window.scrollY;
        const pct = totalHeight > 0 ? (currentScroll / totalHeight) * 100 : 0;
        setScrollProgress(Math.min(100, Math.max(0, pct)));
        frame = 0;
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    // Observe active scene
    const sceneElements = SCENE_IDS.map((id) => document.getElementById(id)).filter(
      Boolean,
    ) as HTMLElement[];

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          const topVisible = visible.reduce((prev, curr) =>
            Math.abs(curr.boundingClientRect.top) < Math.abs(prev.boundingClientRect.top) ? curr : prev,
          );
          const sceneIndex = SCENE_IDS.indexOf(topVisible.target.id);
          if (sceneIndex !== -1) {
            setActiveSceneNumber(Math.min(8, sceneIndex + 1));
          }
        }
      },
      {
        rootMargin: "-20% 0px -40% 0px",
        threshold: [0, 0.2, 0.5],
      },
    );

    sceneElements.forEach((el) => observer.observe(el));

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="trk01-root">
      {/* Quiet Sticky Navigation & Reading Line */}
      <Trk01Nav
        subjectHref={subjectHref}
        subjectLabel={subjectLabel}
        scrollProgress={scrollProgress}
        activeSceneNumber={activeSceneNumber}
      />

      {/* 8 Clean Editorial Scroll Scenes + Recall */}
      <main id="main-content" role="main">
        {/* Sahne 1: Aynı Sözcük */}
        <Scene01Hero />

        {/* Sahne 2: GÖZ — Canlı Bağlam Dönüşümü */}
        <Scene02GozShift />

        {/* Sahne 3: Dört Anlam Türü & Somut/Soyut */}
        <Scene03MeaningTypes />

        {/* Sahne 4: Bağ Sürüyor mu? (Yan vs Mecaz) */}
        <Scene04BondTest />

        {/* Sahne 5: Kelimelerin İlişkisi & Sesteşlik */}
        <Scene05Relations />

        {/* Sahne 6: Öğüt Veriyor mu? (Deyim vs Atasözü) */}
        <Scene06IdiomProverb />

        {/* Sahne 7: Söz Öbekleri (Dolaylama, Güzel Adlandırma, İkileme) */}
        <Scene07WordGroups />

        {/* Sahne 8: Burada Hata Yapılıyor (KPSS Tuzakları) */}
        <Scene08ExamTraps />

        {/* Sahne 9 / Recall: Hatırla & Test Et (11 Workbook Kartı) */}
        <Scene09Recall
          cards={content.workbook}
          subjectHref={subjectHref}
          subjectLabel={subjectLabel}
          next={next}
        />
      </main>
    </div>
  );
}
