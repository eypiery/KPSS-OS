"use client";

import { useEffect } from "react";
import type { Trk02Content } from "../trk02-data";
import { Trk02Nav } from "@/features/trk02/components/trk02-nav";
import { Scene01Hero } from "@/features/trk02/components/scene-01-hero";
import { Scene02Objectivity } from "@/features/trk02/components/scene-02-objectivity";
import { Scene03Relations } from "@/features/trk02/components/scene-03-relations";
import { Scene04ImpliedMeaning } from "@/features/trk02/components/scene-04-implied-meaning";
import { Scene05AttitudesStyles } from "@/features/trk02/components/scene-05-attitudes-styles";
import { Scene06CertaintyTrap } from "@/features/trk02/components/scene-06-certainty-trap";
import { Scene07ExamTraps } from "@/features/trk02/components/scene-07-exam-traps";
import { Scene08Recall } from "@/features/trk02/components/scene-08-recall";

import "@/features/trk02/trk02.css";

export interface Trk02ExperienceProps {
  content: Trk02Content;
  subjectHref?: string;
  subjectLabel?: string;
  next?: { href: string; title: string } | null;
}

export function Trk02Experience({
  content,
  subjectHref = "/notlar/turkce",
  subjectLabel = "Türkçe",
  next = null,
}: Trk02ExperienceProps) {
  useEffect(() => {
    // Scroll to top on fresh mount
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className="trk02-root">
      {/* Immersive Navigation Header with progress */}
      <Trk02Nav subjectHref={subjectHref} subjectLabel={subjectLabel} />

      {/* Main Flow: 8 Distinct Storytelling & Learning Scenes */}
      <main id="trk02-main-content">
        {/* Scene 01: Hero - The Sentence Lens */}
        <Scene01Hero />

        {/* Scene 02: Kanıtlanabilirlik (Nesnel vs Öznel) */}
        <Scene02Objectivity />

        {/* Scene 03: Anlam İlişkileri Matrisi (Neden-Sonuç, Amaç-Sonuç, Koşul, Karşılaştırma) */}
        <Scene03Relations />

        {/* Scene 04: Örtülü Anlam (Sezdirilen İleti) */}
        <Scene04ImpliedMeaning />

        {/* Scene 05: Tutum, Duygu & Üslup/İçerik */}
        <Scene05AttitudesStyles />

        {/* Scene 06: Kesin Yargı vs Olasılık */}
        <Scene06CertaintyTrap />

        {/* Scene 07: Sınav Tuzakları (Strikethrough Çıkarım Çizgisi) */}
        <Scene07ExamTraps />

        {/* Scene 08: Aktif Hatırlama & Pekiştirme (10 Workbook Kartı) */}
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
