"use client";

import { useEffect } from "react";
import type { Trk04Content } from "../trk04-data";
import { Trk04Nav } from "@/features/trk04/components/trk04-nav";
import { Scene01Hero } from "@/features/trk04/components/scene-01-hero";
import { Scene02Steps } from "@/features/trk04/components/scene-02-steps";
import { Scene03Rail } from "@/features/trk04/components/scene-03-rail";
import { Scene04Types } from "@/features/trk04/components/scene-04-types";
import { Scene05Modalities } from "@/features/trk04/components/scene-05-modalities";
import { Scene06Collision } from "@/features/trk04/components/scene-06-collision";
import { Scene07ExamTraps } from "@/features/trk04/components/scene-07-exam-traps";
import { Scene08Recall } from "@/features/trk04/components/scene-08-recall";

import "@/features/trk04/trk04.css";

export interface Trk04ExperienceProps {
  content: Trk04Content;
  subjectHref?: string;
  subjectLabel?: string;
  next?: { href: string; title: string } | null;
}

export function Trk04Experience({
  content,
  subjectHref = "/notlar/turkce",
  subjectLabel = "Türkçe",
  next = null,
}: Trk04ExperienceProps) {
  useEffect(() => {
    // Scroll to top on fresh mount
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className="trk04-root">
      {/* Immersive Navigation Header with progress */}
      <Trk04Nav subjectHref={subjectHref} subjectLabel={subjectLabel} />

      {/* Main Flow: 8 Distinct Storytelling & Reasoning Scenes */}
      <main id="trk04-main-content">
        {/* Scene 01: Hero - Kaostan Düzene (Slot Resolution Scrub) */}
        <Scene01Hero />

        {/* Scene 02: Evrensel 4 Adımlı Çözüm Stratejisi */}
        <Scene02Steps />

        {/* Scene 03: Sıralama Motoru & 'Hemen Önce' vs 'Önce' Ayrımı */}
        <Scene03Rail />

        {/* Scene 04: Sözel Mantığın 5 Problem Tipi ve Şemaları */}
        <Scene04Types />

        {/* Scene 05: Kesinlikle Doğru vs Olabilir vs Yanlış */}
        <Scene05Modalities />

        {/* Scene 06: Olumsuz İpuçları ve Çelişki Testi */}
        <Scene06Collision />

        {/* Scene 07: Sınav Tuzakları (Scrubbed Strikethrough) */}
        <Scene07ExamTraps />

        {/* Scene 08: Aktif Hatırlama & Faz 1 Kapanışı (8 Workbook Kartı) */}
        <Scene08Recall
          cards={content.workbook}
          subjectHref={subjectHref}
          subjectLabel={subjectLabel}
          next={next}
        />
      </main>
    </div>
  );
}
